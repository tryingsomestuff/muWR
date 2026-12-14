<?php
declare(strict_types=1);

$config = array_merge([
    'music_root'   => '/home/debian/muWR/library',
    'cache_file'   => sys_get_temp_dir() . '/muWR-index.txt',
    'cache_ttl'    => 3600,
    'ffmpeg'       => 'ffmpeg',
    'flac_bitrate' => '192k',
], is_file(__DIR__ . '/config.php') ? require __DIR__ . '/config.php' : []);

const EXTENSIONS = ['mp3', 'flac'];

function fail(int $code, string $message): never
{
    http_response_code($code);
    header('Content-Type: application/json');
    header('Cache-Control: no-store');
    echo json_encode(['error' => $message]);
    exit;
}

function sendJson(mixed $data): never
{
    header('Content-Type: application/json');
    echo json_encode($data, JSON_INVALID_UTF8_SUBSTITUTE | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

/** @return list<string> paths relative to $root */
function buildIndex(string $root): array
{
    $files = [];
    $it = new RecursiveIteratorIterator(
        new RecursiveDirectoryIterator($root, FilesystemIterator::SKIP_DOTS),
        RecursiveIteratorIterator::LEAVES_ONLY,
        RecursiveIteratorIterator::CATCH_GET_CHILD
    );
    foreach ($it as $file) {
        $path = $file->getPathname();
        // The cache is one path per line.
        if ($file->isFile() && !str_contains($path, "\n")
            && in_array(strtolower($file->getExtension()), EXTENSIONS, true)) {
            $files[] = substr($path, strlen($root) + 1);
        }
    }
    sort($files, SORT_NATURAL | SORT_FLAG_CASE);
    return $files;
}

/** @return list<string> */
function loadIndex(string $root, string $cache, int $ttl): array
{
    if (is_file($cache) && filemtime($cache) > time() - $ttl) {
        return file($cache, FILE_IGNORE_NEW_LINES) ?: [];
    }
    $index = buildIndex($root);
    $tmp = $cache . '.' . bin2hex(random_bytes(4));
    if (file_put_contents($tmp, implode("\n", $index)) !== false) {
        rename($tmp, $cache);
    }
    return $index;
}

function requestedIndex(int $count): ?int
{
    $i = filter_input(INPUT_GET, 'i', FILTER_VALIDATE_INT);
    if ($i === false || ($i !== null && ($i < 0 || $i >= $count))) {
        fail(400, 'Bad i parameter.');
    }
    return $i;
}

function prepareStream(): void
{
    while (ob_get_level() > 0) {
        ob_end_clean();
    }
    set_time_limit(0);
    header('X-Content-Type-Options: nosniff');
    header('Content-Type: audio/mpeg');
}

function streamFile(string $path): void
{
    $size = filesize($path);
    $start = 0;
    $end = $size - 1;

    prepareStream();
    header('Accept-Ranges: bytes');

    $range = $_SERVER['HTTP_RANGE'] ?? '';
    if ($range !== '') {
        if (!preg_match('/^bytes=(\d*)-(\d*)$/', $range, $m) || ($m[1] === '' && $m[2] === '')) {
            http_response_code(416);
            header("Content-Range: bytes */$size");
            return;
        }
        if ($m[1] === '') {
            $start = max(0, $size - (int) $m[2]);
        } else {
            $start = (int) $m[1];
            if ($m[2] !== '') {
                $end = min((int) $m[2], $size - 1);
            }
        }
        if ($start > $end) {
            http_response_code(416);
            header("Content-Range: bytes */$size");
            return;
        }
        http_response_code(206);
        header("Content-Range: bytes $start-$end/$size");
    }

    header('Content-Length: ' . ($end - $start + 1));
    $fh = fopen($path, 'rb');
    fseek($fh, $start);
    $remaining = $end - $start + 1;
    while ($remaining > 0 && !feof($fh) && !connection_aborted()) {
        $chunk = fread($fh, min(65536, $remaining));
        echo $chunk;
        flush();
        $remaining -= strlen($chunk);
    }
    fclose($fh);
}

function streamTranscoded(string $path, string $ffmpeg, string $bitrate): void
{
    // Array form: no shell is involved, so file names need no escaping.
    $proc = proc_open(
        [$ffmpeg, '-v', 'error', '-i', $path, '-vn', '-f', 'mp3', '-b:a', $bitrate, 'pipe:1'],
        [0 => ['file', '/dev/null', 'r'], 1 => ['pipe', 'w'], 2 => ['file', '/dev/null', 'w']],
        $pipes
    );
    if (!is_resource($proc)) {
        fail(500, 'Cannot run ffmpeg.');
    }
    prepareStream();
    header('Accept-Ranges: none');
    while (!feof($pipes[1]) && !connection_aborted()) {
        echo fread($pipes[1], 65536);
        flush();
    }
    fclose($pipes[1]);
    proc_terminate($proc);
    proc_close($proc);
}

$root = rtrim($config['music_root'], '/');
if (!is_dir($root)) {
    fail(500, 'Music library not found, check music_root in config.php.');
}
$index = loadIndex($root, $config['cache_file'], (int) $config['cache_ttl']);
$count = count($index);

switch ($_GET['action'] ?? 'track') {
    case 'db':
        sendJson($index);

    case 'track':
        if ($count === 0) {
            fail(404, 'No music found.');
        }
        $i = requestedIndex($count);
        session_start([
            'cookie_httponly'  => true,
            'cookie_samesite'  => 'Lax',
            'use_strict_mode'  => true,
        ]);
        if ($i === null) {
            $current = $_SESSION['cur_index'] ?? null;
            $random = filter_input(INPUT_GET, 'random', FILTER_VALIDATE_BOOL);
            $i = ($random || !is_int($current)) ? random_int(0, $count - 1) : ($current + 1) % $count;
        }
        $_SESSION['cur_index'] = $i;
        session_write_close();
        header('Cache-Control: no-store');
        sendJson([
            'index' => $i,
            'name'  => $index[$i],
            'url'   => 'muWRapi.php?action=stream&i=' . $i,
        ]);

    case 'stream':
        $i = requestedIndex($count);
        if ($i === null) {
            fail(400, 'Missing i parameter.');
        }
        $path = $root . '/' . $index[$i];
        if (!is_file($path) || !is_readable($path)) {
            fail(404, 'File not found.');
        }
        if (strtolower(pathinfo($path, PATHINFO_EXTENSION)) === 'flac') {
            streamTranscoded($path, $config['ffmpeg'], $config['flac_bitrate']);
        } else {
            streamFile($path);
        }
        break;

    default:
        fail(400, 'Unknown action.');
}
