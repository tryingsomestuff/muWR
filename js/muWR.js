function muWR(container, nodb) {
	'use strict';

	var API = 'muWRapi.php';
	var busy = false;
	var pending = 0;

	container.append(
		'<h2>Micro Web Radio</h2>'
		+ '<audio class="muWR_player" controls autoplay></audio>'
		+ '<div class="muWR_controls">'
		+ '  <button type="button" class="muWR_next" title="Next"><img src="images/next.png" width="48" alt="Next"></button>'
		+ '  <button type="button" class="muWR_shuffle" title="Random"><img src="images/shuffle.png" width="48" alt="Random"></button>'
		+ '</div>'
		+ '<div class="muWR_song"></div>'
		+ '<div class="muWR_loading">... Loading, please wait ...</div>'
		+ (nodb ? '' : '<input class="muWR_search typeahead" type="text" placeholder="Search for a song here!">')
		+ '<div class="muWR_list"><div class="muWR_list_title">Playlist</div></div>'
		+ '<p>Wanna <a href="https://github.com/tryingsomestuff/muWR">contribute</a>?</p>'
	);

	var player = container.find('.muWR_player');
	var song = container.find('.muWR_song');
	var loading = container.find('.muWR_loading');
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
			song.append('<br>', $('<a>', {
				href: 'https://www.youtube.com/watch?v=' + match[1],
				text: 'see on YouTube',
				target: '_blank',
				rel: 'noopener noreferrer'
			}));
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

	function loadDb() {
		request({ action: 'db' })
			.done(function (data) {
				list.append($.map(data, function (name, i) {
					return $('<div class="muWR_item">').attr('data-index', i).text(name)[0];
				}));
				search.typeahead({ name: 'song', local: data, limit: 20, minLength: 4 });
				search.on('typeahead:selected', function (event, selection) {
					search.typeahead('setQuery', '');
					play({ i: data.indexOf(selection.value) });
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
