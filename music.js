(() => {
  "use strict";

  /*
   * 可直接修改此数组替换歌曲：
   * src 支持相对路径，title / artist 会同步显示在紧凑栏与展开面板。
   */
  const musicList = [
    {
      title: "On My Own",
      artist: "Blitz Kids",
      src: "资料/素材/Blitz Kids - On My Own.mp3",
    },
    {
      title: "I DON’T WANNA DO THIS ANYMORE",
      artist: "PVRIS",
      src: "资料/素材/PVRIS - I DON’T WANNA DO THIS ANYMORE.mp3",
    },
    {
      title: "Nox Aeterna",
      artist: "SharaX",
      src: "资料/素材/SharaX - Nox Aeterna.mp3",
    },
    {
      title: "painkiller",
      artist: "Blackbear",
      src: "资料/素材/Blackbear - painkiller.mp3",
    },
    {
      title: "QUEEN",
      artist: "Will Stetson",
      src: "资料/素材/Will Stetson - QUEEN.mp3",
    },
    {
      title: "Benevolence",
      artist: "SharaX",
      src: "资料/素材/SharaX - Benevolence.mp3",
    },
    {
      title: "Malevolence",
      artist: "SharaX",
      src: "资料/素材/SharaX - Malevolence.mp3",
    },
  ];

  const player = document.querySelector("#musicPlayer");
  if (!player) return;

  function markTouchMode(event) {
    if (
      event?.pointerType === "touch" ||
      window.matchMedia("(pointer: coarse)").matches ||
      navigator.maxTouchPoints > 0
    ) {
      player.classList.add("is-touch");
    }
  }

  markTouchMode();
  player.addEventListener(
    "pointerdown",
    markTouchMode,
    { capture: true, passive: true }
  );

  const audio = document.querySelector("#musicAudio");
  const playButton = document.querySelector("#musicPlay");
  const panelPlayButton = document.querySelector("#musicPanelPlay");
  const previousButton = document.querySelector("#musicPrevious");
  const nextButton = document.querySelector("#musicNext");
  const loopButton = document.querySelector("#musicLoop");
  const shuffleButton = document.querySelector("#musicShuffle");
  const muteButton = document.querySelector("#musicMute");
  const volumeInput = document.querySelector("#musicVolume");
  const volumeValue = document.querySelector("#musicVolumeValue");
  const titleLabel = document.querySelector("#musicTitle");
  const artistLabel = document.querySelector("#musicArtist");
  const panelTitle = document.querySelector("#musicPanelTitle");
  const panelArtist = document.querySelector("#musicPanelArtist");
  const timeLabel = document.querySelector("#musicTime");
  const panelTime = document.querySelector("#musicPanelTime");
  const mainProgress = document.querySelector("#musicProgress");
  const progressFill = document.querySelector("#musicFill");
  const progressThumb = document.querySelector("#musicThumb");
  const panelSeek = document.querySelector("#musicPanelSeek");
  const expandedPanel = document.querySelector("#musicExpanded");
  const expandButton = document.querySelector("#musicExpand");
  const copyButton = document.querySelector("#musicCopy");
  const playlistElement = document.querySelector("#musicPlaylist");
  const playlistCount = document.querySelector("#musicCount");
  const playlistShell = document.querySelector(".music-playlist-shell");
  const playlistTrack = document.querySelector("#musicPlaylistTrack");
  const playlistThumb = document.querySelector("#musicPlaylistThumb");

  const STORAGE_KEY = "personal-web-music-v1";
  const DURATION_FALLBACK = 0;
  const SAVE_INTERVAL_MS = 1800;

  let currentIndex = 0;
  let loadedTrackIndex = -1;
  let trackLoadToken = 0;
  let volume = 0.72;
  let previousVolume = 0.72;
  let loopEnabled = false;
  let shuffleEnabled = false;
  let expanded = false;
  let pendingSeekTime = 0;
  let previewTime = null;
  let previewFrame = 0;
  let draggingProgress = false;
  let panelSeeking = false;
  let draggingPlaylistScrollbar = false;
  let playlistTouch = null;
  let suppressPlaylistClick = false;
  let lastSavedAt = 0;
  let errorMessage = "";

  function formatTime(seconds) {
    const safeSeconds =
      Number.isFinite(seconds) && seconds > 0
        ? Math.floor(seconds)
        : DURATION_FALLBACK;
    const minutes = Math.floor(safeSeconds / 60);
    const remainder = safeSeconds % 60;
    return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(
      2,
      "0"
    )}`;
  }

  function readSavedState() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      return {
        track:
          Number.isInteger(parsed.track) &&
          parsed.track >= 0 &&
          parsed.track < musicList.length
            ? parsed.track
            : 0,
        currentTime:
          Number.isFinite(parsed.currentTime) && parsed.currentTime > 0
            ? parsed.currentTime
            : 0,
        volume:
          Number.isFinite(parsed.volume) &&
          parsed.volume >= 0 &&
          parsed.volume <= 1
            ? parsed.volume
            : 0.72,
        loop: Boolean(parsed.loop),
        shuffle: Boolean(parsed.shuffle),
      };
    } catch {
      return {
        track: 0,
        currentTime: 0,
        volume: 0.72,
        loop: false,
        shuffle: false,
      };
    }
  }

  function saveState(force = false) {
    const now = performance.now();
    if (!force && now - lastSavedAt < SAVE_INTERVAL_MS) return;
    lastSavedAt = now;

    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          track: currentIndex,
          currentTime: Number.isFinite(audio.currentTime)
            ? audio.currentTime
            : 0,
          volume,
          loop: loopEnabled,
          shuffle: shuffleEnabled,
        })
      );
    } catch {
      // Private browsing or strict storage policies can disable localStorage.
    }
  }

  function track() {
    return musicList[currentIndex];
  }

  function updateTrackLabels() {
    const item = track();
    titleLabel.textContent = errorMessage || item.title;
    artistLabel.textContent = errorMessage ? "CLICK TO RETRY" : item.artist;
    panelTitle.textContent = item.title;
    panelArtist.textContent = errorMessage ? errorMessage : item.artist;
    player.classList.toggle("is-error", Boolean(errorMessage));
  }

  function updatePlayState() {
    const playing = !audio.paused && !audio.ended && !errorMessage;
    player.classList.toggle("is-playing", playing);
    playButton.setAttribute("aria-label", playing ? "暂停" : "播放");
    panelPlayButton.setAttribute("aria-label", playing ? "暂停" : "播放");
    updatePlaylistState();
  }

  function setLoading(loading) {
    player.classList.toggle("is-loading", loading);
  }

  function cancelProgressPreview() {
    if (!previewFrame) return;
    cancelAnimationFrame(previewFrame);
    previewFrame = 0;
  }

  function scheduleProgressPreview(time) {
    previewTime = time;
    if (previewFrame) return;

    previewFrame = requestAnimationFrame(() => {
      previewFrame = 0;
      if (previewTime !== null) updateProgress(previewTime);
    });
  }

  function commitAudioSeek(time) {
    if (!Number.isFinite(time) || !Number.isFinite(audio.duration)) return false;

    // Leaving a tiny guard before the media end prevents an accidental
    // "ended" event when a slider is released exactly at 100%.
    const guard = Math.min(0.05, audio.duration / 2);
    const target = Math.max(0, Math.min(audio.duration - guard, time));
    if (Math.abs(audio.currentTime - target) < 0.02) return true;

    try {
      audio.currentTime = target;
      return true;
    } catch {
      // Seeking is not available until the browser exposes a media timeline.
      return false;
    }
  }

  function setError(message) {
    errorMessage = message;
    setLoading(false);
    player.classList.remove("is-playing");
    updateTrackLabels();
    updatePlayState();
  }

  function clearError() {
    if (!errorMessage) return;
    errorMessage = "";
    updateTrackLabels();
  }

  function updateProgress(seekPreview = null) {
    const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
    const current =
      seekPreview !== null
        ? seekPreview
        : Number.isFinite(audio.currentTime)
          ? audio.currentTime
          : 0;
    const ratio = duration > 0 ? Math.max(0, Math.min(1, current / duration)) : 0;
    const percent = ratio * 100;

    progressFill.style.width = `${percent}%`;
    progressThumb.style.left = `${percent}%`;
    mainProgress.setAttribute("aria-valuenow", String(Math.round(percent)));
    mainProgress.setAttribute(
      "aria-valuetext",
      `${formatTime(current)} / ${formatTime(duration)}`
    );

    const compactTime = formatTime(current);
    timeLabel.textContent =
      window.innerWidth > 1570
        ? `${compactTime} / ${formatTime(duration)}`
        : compactTime;
    panelTime.textContent = `${formatTime(current)} / ${formatTime(duration)}`;

    if (!panelSeeking) panelSeek.value = String(percent);
  }

  function updateVolumeUI() {
    const displayVolume = audio.muted ? 0 : volume;
    volumeInput.value = String(displayVolume);
    volumeValue.textContent = `${Math.round(displayVolume * 100)}%`;
    muteButton.setAttribute("aria-pressed", String(audio.muted || volume === 0));
    player.classList.toggle("is-muted", audio.muted || volume === 0);
  }

  function updateModeButtons() {
    if (loopEnabled && shuffleEnabled) shuffleEnabled = false;
    loopButton.setAttribute("aria-pressed", String(loopEnabled));
    loopButton.classList.toggle("is-active", loopEnabled);
    shuffleButton.setAttribute("aria-pressed", String(shuffleEnabled));
    shuffleButton.classList.toggle("is-active", shuffleEnabled);
    audio.loop = loopEnabled;
  }

  function loadTrack(index, options = {}) {
    const nextIndex = ((index % musicList.length) + musicList.length) % musicList.length;
    const { autoplay = false, restoreTime = 0, forceReload = false } = options;
    const canReuseLoadedTrack =
      !forceReload &&
      loadedTrackIndex === nextIndex &&
      audio.dataset.trackIndex === String(nextIndex) &&
      !errorMessage &&
      !audio.error;

    cancelProgressPreview();
    currentIndex = nextIndex;
    pendingSeekTime = restoreTime;
    previewTime = null;
    clearError();
    updateTrackLabels();
    updatePlaylistState();

    // Selecting the already loaded song must not tear down and reconnect the
    // media element. Resume it in place (restarting only if it had ended).
    if (canReuseLoadedTrack) {
      if (audio.ended) {
        audio.currentTime = 0;
        updateProgress(0);
      }
      if (autoplay) playAudio();
      return;
    }

    trackLoadToken += 1;
    loadedTrackIndex = nextIndex;
    setLoading(true);
    updateProgress(0);
    audio.pause();
    audio.preload = "auto";
    audio.src = new URL(track().src, window.location.href).href;
    audio.dataset.trackIndex = String(nextIndex);
    player.classList.remove("is-playing");
    if (restoreTime === 0) saveState(true);

    // Mobile browsers only grant playback permission while the click/tap
    // event is still active. Start play() immediately instead of waiting for
    // the asynchronous loadedmetadata event.
    if (autoplay) playAudio();
  }

  async function playAudio() {
    if (errorMessage || audio.error) {
      const retryTime = Number.isFinite(audio.currentTime)
        ? audio.currentTime
        : 0;
      clearError();
      loadTrack(currentIndex, {
        autoplay: true,
        restoreTime: retryTime,
        forceReload: true,
      });
      return;
    }

    if (!audio.src) {
      loadTrack(currentIndex, { autoplay: true, forceReload: true });
      return;
    }

    if (audio.readyState < 2) setLoading(true);
    const requestToken = trackLoadToken;

    try {
      await audio.play();
    } catch (error) {
      // Changing tracks quickly can reject the superseded play() promise with
      // AbortError. It is not a load failure and must not interrupt the new
      // song or flash an error state.
      if (
        error?.name === "AbortError" ||
        requestToken !== trackLoadToken
      ) {
        return;
      }
      setError(errorMessage || "音频加载失败");
      saveState(true);
    }
  }

  function togglePlayback() {
    if (audio.paused || audio.ended) {
      playAudio();
    } else {
      audio.pause();
    }
  }

  function chooseNextIndex(direction) {
    if (shuffleEnabled && musicList.length > 1) {
      let candidate = currentIndex;
      while (candidate === currentIndex) {
        candidate = Math.floor(Math.random() * musicList.length);
      }
      return candidate;
    }
    return currentIndex + direction;
  }

  function changeTrack(direction) {
    const shouldContinuePlaying = !audio.paused || audio.ended;
    loadTrack(chooseNextIndex(direction), {
      autoplay: shouldContinuePlaying,
    });
  }

  function setExpanded(nextExpanded) {
    expanded = Boolean(nextExpanded);
    player.classList.toggle("is-expanded", expanded);
    expandedPanel.setAttribute("aria-hidden", String(!expanded));
    expandButton.setAttribute("aria-expanded", String(expanded));
    const label = expanded ? "收起音乐控制面板" : "展开音乐控制面板";
    expandButton.setAttribute("aria-label", label);
    copyButton.setAttribute("aria-label", label);
    if (expanded) requestAnimationFrame(updatePlaylistScrollbar);
  }

  function updatePlaylistState() {
    [...playlistElement.querySelectorAll(".music-list-select")].forEach(
      (button, index) => {
        const active = index === currentIndex;
        button.classList.toggle("is-current", active);
        if (active) {
          button.setAttribute("aria-current", "true");
        } else {
          button.removeAttribute("aria-current");
        }
        button.setAttribute(
          "aria-label",
          `${active ? "当前歌曲" : "播放"}：${musicList[index].title}，${musicList[index].artist}`
        );
      }
    );
    requestAnimationFrame(() => {
      ensureCurrentPlaylistVisible();
      updatePlaylistScrollbar();
    });
  }

  function updatePlaylistScrollbar() {
    const clientHeight = playlistElement.clientHeight;
    const scrollHeight = playlistElement.scrollHeight;
    const trackHeight = playlistTrack.clientHeight;
    if (!clientHeight || !scrollHeight || !trackHeight) return;

    const maxScroll = Math.max(0, scrollHeight - clientHeight);
    const thumbHeight = Math.min(
      trackHeight,
      Math.max(24, (clientHeight / scrollHeight) * trackHeight)
    );
    const available = Math.max(1, trackHeight - thumbHeight);
    const ratio = maxScroll > 0 ? playlistElement.scrollTop / maxScroll : 0;

    playlistThumb.style.height = `${Math.round(thumbHeight)}px`;
    playlistThumb.style.transform = `translateY(${Math.round(
      Math.max(0, Math.min(1, ratio)) * available
    )}px)`;
    playlistTrack.setAttribute(
      "aria-valuenow",
      String(Math.round(Math.max(0, Math.min(1, ratio)) * 100))
    );
  }

  function ensureCurrentPlaylistVisible() {
    const current = playlistElement.querySelector(".music-list-select.is-current");
    if (!current) return;

    const row = current.closest("li");
    const rowTop = row.offsetTop;
    const rowBottom = rowTop + row.offsetHeight;
    const viewTop = playlistElement.scrollTop;
    const viewBottom = viewTop + playlistElement.clientHeight;

    if (rowTop < viewTop) {
      playlistElement.scrollTop = rowTop;
    } else if (rowBottom > viewBottom) {
      playlistElement.scrollTop = rowBottom - playlistElement.clientHeight;
    }
    updatePlaylistScrollbar();
  }

  function scrollPlaylistFromTrackPointer(event) {
    const rect = playlistTrack.getBoundingClientRect();
    const thumbHeight = playlistThumb.offsetHeight || 24;
    const available = Math.max(1, rect.height - thumbHeight);
    const ratio = Math.max(
      0,
      Math.min(1, (event.clientY - rect.top - thumbHeight / 2) / available)
    );
    const maxScroll = Math.max(
      0,
      playlistElement.scrollHeight - playlistElement.clientHeight
    );
    playlistElement.scrollTop = ratio * maxScroll;
    updatePlaylistScrollbar();
  }

  function renderPlaylist() {
    playlistCount.textContent = String(musicList.length).padStart(2, "0");
    playlistElement.replaceChildren(
      ...musicList.map((item, index) => {
        const row = document.createElement("li");
        const button = document.createElement("button");
        const number = document.createElement("span");
        const copy = document.createElement("span");
        const title = document.createElement("strong");
        const artist = document.createElement("small");
        const bars = document.createElement("span");

        button.type = "button";
        button.className = "music-list-select";
        number.className = "music-list-index";
        number.textContent = String(index + 1).padStart(2, "0");
        copy.className = "music-list-copy";
        title.textContent = item.title;
        artist.textContent = item.artist;
        copy.append(title, artist);
        bars.className = "music-list-bars";
        bars.setAttribute("aria-hidden", "true");
        bars.append(
          document.createElement("i"),
          document.createElement("i"),
          document.createElement("i")
        );
        button.append(number, copy, bars);
        button.addEventListener("click", () => {
          loadTrack(index, { autoplay: true });
          setExpanded(true);
        });
        row.append(button);
        return row;
      })
    );
    updatePlaylistState();
    requestAnimationFrame(updatePlaylistScrollbar);
  }

  function setVolume(nextVolume, persist = true) {
    volume = Math.max(0, Math.min(1, nextVolume));
    audio.volume = volume;
    if (volume > 0) {
      audio.muted = false;
      previousVolume = volume;
    }
    updateVolumeUI();
    if (persist) saveState(true);
  }

  function ratioFromPointer(event, element = mainProgress) {
    const rect = element.getBoundingClientRect();
    return Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  }

  /* ------------------------------------------------------------------------
     Audio events
     ------------------------------------------------------------------------ */
  audio.addEventListener("loadedmetadata", () => {
    audio.loop = loopEnabled;
    audio.volume = volume;

    if (
      pendingSeekTime > 0 &&
      Number.isFinite(audio.duration) &&
      pendingSeekTime < audio.duration
    ) {
      commitAudioSeek(pendingSeekTime);
    }
    pendingSeekTime = 0;
    updateProgress();
    updateVolumeUI();
    saveState(true);

  });

  audio.addEventListener("waiting", () => {
    if (!audio.paused) setLoading(true);
  });
  audio.addEventListener("canplay", () => setLoading(false));
  audio.addEventListener("playing", () => {
    clearError();
    setLoading(false);
    updatePlayState();
  });
  audio.addEventListener("pause", updatePlayState);
  audio.addEventListener("timeupdate", () => {
    if (!draggingProgress && !panelSeeking) updateProgress();
    saveState();
  });
  audio.addEventListener("durationchange", () => updateProgress());
  audio.addEventListener("ended", () => {
    if (loopEnabled) return;

    const hasNext =
      shuffleEnabled || currentIndex < musicList.length - 1;
    if (hasNext) {
      loadTrack(chooseNextIndex(1), { autoplay: true });
      return;
    }

    audio.currentTime = 0;
    updateProgress();
    updatePlayState();
    saveState(true);
  });
  audio.addEventListener("error", () => {
    setError("音频加载失败");
    saveState(true);
  });

  /* ------------------------------------------------------------------------
     Compact controls
     ------------------------------------------------------------------------ */
  playButton.addEventListener("click", togglePlayback);
  panelPlayButton.addEventListener("click", togglePlayback);
  previousButton.addEventListener("click", () => changeTrack(-1));
  nextButton.addEventListener("click", () => changeTrack(1));

  loopButton.addEventListener("click", () => {
    loopEnabled = !loopEnabled;
    if (loopEnabled) shuffleEnabled = false;
    updateModeButtons();
    saveState(true);
  });

  shuffleButton.addEventListener("click", () => {
    shuffleEnabled = !shuffleEnabled;
    if (shuffleEnabled) loopEnabled = false;
    updateModeButtons();
    saveState(true);
  });

  muteButton.addEventListener("click", () => {
    audio.muted = !audio.muted;
    if (!audio.muted && volume === 0) {
      volume = previousVolume || 0.72;
      audio.volume = volume;
    }
    updateVolumeUI();
    saveState(true);
  });

  volumeInput.addEventListener("input", () => {
    audio.muted = false;
    setVolume(Number(volumeInput.value));
    updateVolumeUI();
  });

  expandButton.addEventListener("click", () => setExpanded(!expanded));
  copyButton.addEventListener("click", () => setExpanded(!expanded));

  document.addEventListener("pointerdown", (event) => {
    if (expanded && !player.contains(event.target)) setExpanded(false);
  });

  /* ------------------------------------------------------------------------
     Playlist scrolling: native wheel/touch inside the list plus the custom
     draggable track shown on the right edge of the playlist.
     ------------------------------------------------------------------------ */
  playlistElement.addEventListener(
    "wheel",
    (event) => {
      event.stopPropagation();
    },
    { passive: true }
  );
  playlistElement.addEventListener("scroll", updatePlaylistScrollbar, {
    passive: true,
  });

  playlistElement.addEventListener(
    "touchstart",
    (event) => {
      if (event.touches.length !== 1) return;
      playlistTouch = {
        startY: event.touches[0].clientY,
        startScroll: playlistElement.scrollTop,
        moved: false,
      };
    },
    { passive: true }
  );

  playlistElement.addEventListener(
    "touchmove",
    (event) => {
      if (!playlistTouch || event.touches.length !== 1) return;
      const deltaY = event.touches[0].clientY - playlistTouch.startY;

      if (Math.abs(deltaY) > 3) {
        playlistTouch.moved = true;
        event.preventDefault();
        playlistElement.scrollTop =
          playlistTouch.startScroll - deltaY;
        updatePlaylistScrollbar();
      }
    },
    { passive: false }
  );

  playlistElement.addEventListener(
    "touchend",
    () => {
      if (playlistTouch?.moved) {
        suppressPlaylistClick = true;
        window.setTimeout(() => {
          suppressPlaylistClick = false;
        }, 0);
      }
      playlistTouch = null;
    },
    { passive: true }
  );

  playlistElement.addEventListener("touchcancel", () => {
    playlistTouch = null;
  });

  playlistElement.addEventListener(
    "click",
    (event) => {
      if (!suppressPlaylistClick) return;
      event.preventDefault();
      event.stopPropagation();
      suppressPlaylistClick = false;
    },
    true
  );

  playlistTrack.addEventListener("pointerdown", (event) => {
    draggingPlaylistScrollbar = true;
    try {
      playlistTrack.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic/keyboard-driven pointer events may not have capture support.
    }
    scrollPlaylistFromTrackPointer(event);
  });

  playlistTrack.addEventListener("pointermove", (event) => {
    if (!draggingPlaylistScrollbar) return;
    scrollPlaylistFromTrackPointer(event);
  });

  function finishPlaylistDrag() {
    draggingPlaylistScrollbar = false;
  }

  playlistTrack.addEventListener("pointerup", finishPlaylistDrag);
  playlistTrack.addEventListener("pointercancel", finishPlaylistDrag);

  playlistTrack.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    event.stopPropagation();
    playlistElement.scrollBy({
      top: event.key === "ArrowDown" ? 72 : -72,
      behavior: "smooth",
    });
  });

  /* ------------------------------------------------------------------------
     Progress bar: click to seek and drag with a live time preview
     ------------------------------------------------------------------------ */
  mainProgress.addEventListener("pointerdown", (event) => {
    if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
    event.preventDefault();
    draggingProgress = true;
    mainProgress.setPointerCapture(event.pointerId);
    scheduleProgressPreview(ratioFromPointer(event) * audio.duration);
  });

  mainProgress.addEventListener("pointermove", (event) => {
    if (!draggingProgress) return;
    event.preventDefault();
    scheduleProgressPreview(ratioFromPointer(event) * audio.duration);
  });

  function finishSeeking(event) {
    if (!draggingProgress) return;
    event.preventDefault();
    const targetTime = ratioFromPointer(event) * audio.duration;
    draggingProgress = false;
    cancelProgressPreview();
    commitAudioSeek(targetTime);
    previewTime = null;
    updateProgress();
    saveState(true);
  }

  mainProgress.addEventListener("pointerup", finishSeeking);
  mainProgress.addEventListener("pointercancel", () => {
    draggingProgress = false;
    cancelProgressPreview();
    previewTime = null;
    updateProgress();
  });

  panelSeek.addEventListener("input", () => {
    if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
    panelSeeking = true;
    scheduleProgressPreview(
      (Number(panelSeek.value) / 100) * audio.duration
    );
  });

  panelSeek.addEventListener("change", () => {
    if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
    const targetTime = (Number(panelSeek.value) / 100) * audio.duration;
    cancelProgressPreview();
    commitAudioSeek(targetTime);
    previewTime = null;
    panelSeeking = false;
    updateProgress();
    saveState(true);
  });

  /* ------------------------------------------------------------------------
     Keyboard controls (active when focus is inside the player)
     ------------------------------------------------------------------------ */
  player.addEventListener("keydown", (event) => {
    const tagName = event.target.tagName;
    const isRange = tagName === "INPUT" && event.target.type === "range";
    const isButton = tagName === "BUTTON" || tagName === "A";

    if (event.code === "Space") {
      // Native buttons already translate Space into click.
      if (isButton) return;
      event.preventDefault();
      togglePlayback();
      return;
    }

    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      if (isRange) return;
      event.preventDefault();
      const direction = event.key === "ArrowRight" ? 1 : -1;
      if (Number.isFinite(audio.duration)) {
        commitAudioSeek(
          Math.max(0, audio.currentTime + direction * 5)
        );
        updateProgress();
        saveState(true);
      }
      return;
    }

    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      if (isRange) return;
      event.preventDefault();
      const direction = event.key === "ArrowUp" ? 0.05 : -0.05;
      setVolume(volume + direction);
    }
  });

  window.addEventListener("pagehide", () => saveState(true));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") saveState(true);
  });

  /* ------------------------------------------------------------------------
     Initial state
     ------------------------------------------------------------------------ */
  const saved = readSavedState();
  volume = saved.volume;
  previousVolume = saved.volume || 0.72;
  loopEnabled = saved.loop;
  shuffleEnabled = !loopEnabled && saved.shuffle;
  audio.volume = volume;
  audio.loop = loopEnabled;
  updateModeButtons();
  updateVolumeUI();
  renderPlaylist();
  loadTrack(saved.track, {
    autoplay: false,
    restoreTime: saved.currentTime,
  });

  // Public API reserved for future playlist/settings panels.
  window.PortfolioMusic = Object.freeze({
    musicList,
    play: playAudio,
    pause: () => audio.pause(),
    toggle: togglePlayback,
    playTrack(index) {
      loadTrack(index, { autoplay: true });
    },
  });
})();
