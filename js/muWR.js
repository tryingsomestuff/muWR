function muWR(container, nodb) {
	'use strict';

	var API = 'muWRapi.php';
	var busy = false;
	var pending = 0;

	container.append(
		'<div class="muWR_top no-thumbnail">'
		+ '<div class="muWR_main">'
		+ '  <h2>Micro Web Radio</h2>'
		+ '  <audio class="muWR_player" controls autoplay></audio>'
		+ '  <div class="muWR_controls">'
		+ '    <button type="button" class="muWR_next" title="Next"><img src="images/next.png" width="48" alt="Next"></button>'
		+ '    <button type="button" class="muWR_shuffle" title="Random"><img src="images/shuffle.png" width="48" alt="Random"></button>'
		+ '  </div>'
		+ '  <div class="muWR_song"></div>'
		+ '  <div class="muWR_loading">... Loading, please wait ...</div>'
		+ '  ' + (nodb ? '' : '<div class="muWR_searchbox"><input class="muWR_search" type="search" autocomplete="off" placeholder="Search for a song here!"></div>')
		+ '</div>'
		+ '<a class="muWR_thumbnail" aria-label="Pochette de la chanson"><img alt="Pochette de la chanson"></a>'
		+ '</div>'
		+ '<div class="muWR_list"><div class="muWR_list_title">Playlist</div></div>'
		+ '<p>Wanna <a href="https://github.com/tryingsomestuff/muWR">contribute</a>?</p>'
	);

	var top = container.find('.muWR_top');
	var player = container.find('.muWR_player');
	var song = container.find('.muWR_song');
	var loading = container.find('.muWR_loading');
	var thumbnail = container.find('.muWR_thumbnail');
	var thumbnailImage = thumbnail.find('img');
	var vinylImage = 'images/vinyl.svg';

	thumbnailImage.on('error', function () {
		thumbnail.attr('tabindex', '-1').removeAttr('href target rel');
		thumbnail.removeClass('youtube-thumbnail').addClass('vinyl-thumbnail');
		thumbnailImage.attr('src', vinylImage).attr('alt', 'Disque vinyle');
		top.removeClass('no-thumbnail');
	});
	var buttons = container.find('.muWR_next, .muWR_shuffle');
	var list = container.find('.muWR_list');
	var search = container.find('.muWR_search');

	function request(params) {
		pending++;
		loading.show();
		return $.getJSON(API, params).always(function () {
			if (--pending === 0) {
				loading.hide();
			}
		});
	}

	function showError(xhr) {
		var message = (xhr.responseJSON && xhr.responseJSON.error) || xhr.statusText || 'request failed';
		song.text('ERROR: ' + message);
	}

	function showSong(name) {
		song.text(name);
		var match = /\[([A-Za-z0-9_-]{11})\]\.mp3$/i.exec(name);
		if (match) {
			var youtubeUrl = 'https://www.youtube.com/watch?v=' + match[1];
			song.append('<br>', $('<a>', {
				href: youtubeUrl,
				text: 'see on YouTube',
				target: '_blank',
				rel: 'noopener noreferrer'
			}));
			thumbnail.attr({
				href: youtubeUrl,
				target: '_blank',
				rel: 'noopener noreferrer',
				'aria-label': 'Voir la chanson sur YouTube'
			}).removeAttr('tabindex');
			thumbnail.removeClass('vinyl-thumbnail').addClass('youtube-thumbnail');
			thumbnailImage.attr('src', 'https://i.ytimg.com/vi/' + match[1] + '/mqdefault.jpg').attr('alt', 'Miniature YouTube');
			top.removeClass('no-thumbnail');
		} else {
			thumbnail.attr('tabindex', '-1').removeAttr('href target rel');
			thumbnail.removeClass('youtube-thumbnail').addClass('vinyl-thumbnail');
			thumbnailImage.attr('src', vinylImage).attr('alt', 'Disque vinyle');
			top.removeClass('no-thumbnail');
		}
	}

	function play(params) {
		if (busy) {
			return;
		}
		busy = true;
		buttons.prop('disabled', true);
		request($.extend({ action: 'track' }, params))
			.done(function (track) {
				showSong(track.name);
				player.attr('src', track.url);
				var promise = player[0].play();
				if (promise) {
					// Browsers may block autoplay until the user interacts with the page.
					promise.catch(function () {});
				}
			})
			.fail(showError)
			.always(function () {
				busy = false;
				buttons.prop('disabled', false);
			});
	}

	// Case, accent and apostrophe insensitive: "l'ete" matches "L’Été", "coeur" matches "Cœur".
	function normalize(text) {
		return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
			.replace(/[’‘`´]/g, "'").replace(/œ/g, 'oe').replace(/æ/g, 'ae');
	}

	function loadDb() {
		request({ action: 'db' })
			.done(function (data) {
				var items = $.map(data, function (name, i) {
					return $('<div class="muWR_item">').attr('data-index', i).text(name)[0];
				});
				var keys = $.map(data, normalize);
				var timer;
				list.append(items);

				function filter() {
					clearTimeout(timer);
					var words = normalize(search.val()).split(/\s+/).filter(Boolean);
					for (var i = 0; i < items.length; i++) {
						var key = keys[i];
						items[i].hidden = !words.every(function (word) {
							return key.indexOf(word) !== -1;
						});
					}
					list.scrollTop(0);
				}

				search.on('input', function () {
					clearTimeout(timer);
					timer = setTimeout(filter, 150);
				});
				search.on('keydown', function (event) {
					if (event.key === 'Enter') {
						filter();
						var first = items.find(function (item) {
							return !item.hidden;
						});
						if (first) {
							play({ i: first.getAttribute('data-index') });
						}
					}
				});
			})
			.fail(showError);
	}

	list.on('click', '.muWR_item', function () {
		play({ i: $(this).attr('data-index') });
	});
	container.find('.muWR_next').on('click', function () {
		play({});
	});
	container.find('.muWR_shuffle').on('click', function () {
		play({ random: 1 });
	});
	player.on('ended', function () {
		play({});
	});

	if (!nodb) {
		loadDb();
	}
	play({});
}
