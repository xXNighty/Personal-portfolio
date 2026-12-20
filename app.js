(() => {
  "use strict";

  const root = document.documentElement;
  const body = document.body;
  const homePage = document.querySelector("#homePage");
  const contentPage = document.querySelector("#contentPage");
  const contentScroll = document.querySelector("#contentScroll");
  const enterButton = document.querySelector("#enterContent");
  const leaveButton = document.querySelector("#leaveContent");
  const mobilePageProgress = document.querySelector("#mobilePageProgress");
  const transitionDuration = 780;

  const screens = [
    homePage,
    document.querySelector("#about"),
    document.querySelector("#work"),
    document.querySelector("#toolkit"),
    document.querySelector("#experience"),
  ].filter(Boolean);

  const nativeScrollQuery = window.matchMedia(
    "(max-width: 768px), (pointer: coarse)"
  );

  let nativeScrollMode = false;
  let pageState = "home";
  let transitionTimer = 0;
  let scrollStopTimer = 0;
  let targetScreen = null;
  let currentScreen = 0;
  let nativeAnimationFrame = 0;
  let nativeScrollEndTimer = 0;

  function announcePage(activeHome) {
    window.dispatchEvent(
      new CustomEvent("portfolio:page-change", {
        detail: { activeHome, nativeScroll: nativeScrollMode },
      })
    );
  }

  function setPageAccessibility(activeHome) {
    if (nativeScrollMode) {
      homePage.inert = false;
      contentPage.inert = false;
      homePage.setAttribute("aria-hidden", "false");
      contentPage.setAttribute("aria-hidden", "false");
      return;
    }

    homePage.inert = !activeHome;
    contentPage.inert = activeHome;
    homePage.setAttribute("aria-hidden", String(!activeHome));
    contentPage.setAttribute("aria-hidden", String(activeHome));
  }

  function screenTop(index) {
    const screen = screens[Math.max(0, Math.min(screens.length - 1, index))];
    return Math.max(
      0,
      Math.round(window.scrollY + screen.getBoundingClientRect().top)
    );
  }

  function screenIndexFromScroll() {
    const probe = window.scrollY + window.innerHeight * 0.36;
    let index = 0;

    screens.forEach((screen, candidate) => {
      const top = window.scrollY + screen.getBoundingClientRect().top;
      if (top <= probe) index = candidate;
    });

    return index;
  }

  function updateNativeScrollState() {
    if (!nativeScrollMode) return;

    currentScreen = screenIndexFromScroll();
    const activeHome = currentScreen === 0;
    const nextState = activeHome ? "home" : "content";

    body.dataset.currentScreen = String(currentScreen + 1);
    mobilePageProgress.textContent = `${String(currentScreen + 1).padStart(
      2,
      "0"
    )} / ${String(screens.length).padStart(2, "0")}`;

    enterButton.hidden = !activeHome;

    if (pageState !== nextState) {
      pageState = nextState;
      announcePage(activeHome);
    }
  }

  function scrollToScreen(index) {
    if (!nativeScrollMode) return;

    const nextIndex = Math.max(0, Math.min(screens.length - 1, index));
    targetScreen = nextIndex;
    const start = window.scrollY;
    const destination = nextIndex === 0 ? 0 : screenTop(nextIndex);
    const startTime = performance.now();
    const duration = 520;
    const previousBehavior = root.style.scrollBehavior;

    cancelAnimationFrame(nativeAnimationFrame);
    window.clearTimeout(nativeScrollEndTimer);
    root.style.scrollBehavior = "auto";

    const finish = () => {
      cancelAnimationFrame(nativeAnimationFrame);
      window.clearTimeout(nativeScrollEndTimer);
      nativeAnimationFrame = 0;
      nativeScrollEndTimer = 0;
      window.scrollTo(0, destination);
      root.style.scrollBehavior = previousBehavior;
      targetScreen = null;
      updateNativeScrollState();
    };

    const animate = (now) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      window.scrollTo(0, start + (destination - start) * eased);

      if (progress < 1) {
        nativeAnimationFrame = requestAnimationFrame(animate);
      } else {
        finish();
      }
    };

    nativeScrollEndTimer = window.setTimeout(
      finish,
      duration + 60
    );
    nativeAnimationFrame = requestAnimationFrame(animate);
  }

  function cancelNativeScrollMotion() {
    if (nativeAnimationFrame) {
      cancelAnimationFrame(nativeAnimationFrame);
      nativeAnimationFrame = 0;
    }
    if (nativeScrollEndTimer) {
      window.clearTimeout(nativeScrollEndTimer);
      nativeScrollEndTimer = 0;
    }
    targetScreen = null;
    root.style.scrollBehavior = "";
  }

  function scrollImmediately(top) {
    const previousBehavior = root.style.scrollBehavior;
    root.style.scrollBehavior = "auto";
    window.scrollTo(0, top);
    root.style.scrollBehavior = previousBehavior;
  }

  function enterContentPage() {
    if (nativeScrollMode) {
      scrollToScreen(1);
      return;
    }

    if (pageState !== "home") return;

    pageState = "entering";
    window.clearTimeout(transitionTimer);
    contentScroll.scrollTop = 0;
    setPageAccessibility(false);
    announcePage(false);
    body.classList.add("is-content", "is-transitioning");

    transitionTimer = window.setTimeout(() => {
      pageState = "content";
      body.classList.remove("is-transitioning");
      leaveButton.focus({ preventScroll: true });
    }, transitionDuration);
  }

  function returnToHome() {
    if (nativeScrollMode) {
      const anchor = targetScreen ?? currentScreen;
      scrollToScreen(Math.max(0, anchor - 1));
      return;
    }

    if (pageState !== "content") return;

    pageState = "leaving";
    window.clearTimeout(transitionTimer);
    setPageAccessibility(true);
    body.classList.add("is-transitioning", "is-leaving");

    transitionTimer = window.setTimeout(() => {
      pageState = "home";
      body.classList.remove("is-content", "is-leaving", "is-transitioning");
      contentScroll.scrollTop = 0;
      announcePage(true);
      enterButton.focus({ preventScroll: true });
    }, transitionDuration);
  }

  function goToNextScreen() {
    if (!nativeScrollMode) return;
    scrollToScreen((targetScreen ?? currentScreen) + 1);
  }

  enterButton.addEventListener("click", enterContentPage);
  leaveButton.addEventListener("click", returnToHome);

  /* ------------------------------------------------------------------------
     Desktop wheel: vertical page navigation instead of horizontal card motion.
     On the content page, native internal scrolling remains active; reaching its
     top and scrolling up returns to the gallery page.
     ------------------------------------------------------------------------ */
  window.addEventListener(
    "wheel",
    (event) => {
      if (nativeScrollMode) {
        cancelNativeScrollMotion();
        return;
      }
      if (event.defaultPrevented) return;
      if (body.classList.contains("is-transitioning")) {
        event.preventDefault();
        return;
      }

      if (pageState === "home" && event.deltaY > 6) {
        event.preventDefault();
        enterContentPage();
        return;
      }

      if (pageState === "content") {
        const delta =
          event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;

        if (event.deltaY < 0 && contentScroll.scrollTop <= 0) {
          event.preventDefault();
          returnToHome();
          return;
        }

        event.preventDefault();
        contentScroll.scrollTop = Math.max(
          0,
          Math.min(
            contentScroll.scrollHeight - contentScroll.clientHeight,
            contentScroll.scrollTop + delta
          )
        );
      }
    },
    { passive: false }
  );

  window.addEventListener(
    "scroll",
    () => {
      if (!nativeScrollMode) return;
      body.classList.add("is-scrolling");
      updateNativeScrollState();
      window.clearTimeout(scrollStopTimer);
      scrollStopTimer = window.setTimeout(() => {
        body.classList.remove("is-scrolling");
        updateNativeScrollState();
      }, 130);
    },
    { passive: true }
  );

  window.addEventListener(
    "touchstart",
    () => {
      if (nativeScrollMode) cancelNativeScrollMotion();
    },
    { passive: true }
  );

  window.addEventListener(
    "pointerdown",
    (event) => {
      if (
        nativeScrollMode &&
        !event.target.closest?.(".page-cue")
      ) {
        cancelNativeScrollMotion();
      }
    },
    { capture: true, passive: true }
  );

  function applyInteractionMode() {
    const shouldUseNativeScroll = nativeScrollQuery.matches;

    if (shouldUseNativeScroll === nativeScrollMode) {
      if (nativeScrollMode) updateNativeScrollState();
      return;
    }

    nativeScrollMode = shouldUseNativeScroll;
    window.clearTimeout(transitionTimer);
    window.clearTimeout(scrollStopTimer);
    targetScreen = null;

    if (nativeScrollMode) {
      root.classList.add("native-scroll");
      body.classList.add("native-scroll");
      body.classList.remove("is-content", "is-transitioning", "is-leaving");
      pageState = "home";
      currentScreen = 0;
      setPageAccessibility(false);
      scrollImmediately(0);
      announcePage(true);
      updateNativeScrollState();
      requestAnimationFrame(() => {
        if (!nativeScrollMode || nativeAnimationFrame || targetScreen !== null) {
          return;
        }
        scrollImmediately(0);
        updateNativeScrollState();
        requestAnimationFrame(() => {
          if (!nativeAnimationFrame && targetScreen === null) {
            scrollImmediately(0);
            updateNativeScrollState();
          }
        });
      });
      window.setTimeout(() => {
        if (nativeScrollMode && targetScreen === null) {
          updateNativeScrollState();
        }
      }, 240);
      return;
    }

    root.classList.remove("native-scroll");
    body.classList.remove("native-scroll", "is-scrolling");
    contentScroll.scrollTop = 0;
    window.scrollTo(0, 0);
    pageState = "home";
    currentScreen = 0;
    setPageAccessibility(true);
    announcePage(true);
  }

  nativeScrollQuery.addEventListener?.("change", applyInteractionMode);

  /* ------------------------------------------------------------------------
     Contact feedback
     ------------------------------------------------------------------------ */
  function fallbackCopy(text) {
    const field = document.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.appendChild(field);
    field.select();
    const copied = document.execCommand("copy");
    field.remove();
    return copied;
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Local file previews can deny clipboard API access.
    }

    try {
      return fallbackCopy(text);
    } catch {
      return false;
    }
  }

  document.querySelectorAll("[data-copy-wechat]").forEach((button) => {
    const label = button.querySelector("span:last-child");
    const originalLabel = label?.textContent || button.textContent;

    button.addEventListener("click", async () => {
      const copied = await copyText("DreamurrDust45");
      const nextLabel = copied
        ? "已复制微信：DreamurrDust45"
        : "微信：DreamurrDust45";
      if (label) {
        label.textContent = nextLabel;
      } else {
        button.textContent = nextLabel;
      }
      window.setTimeout(() => {
        if (label) {
          label.textContent = originalLabel;
        } else {
          button.textContent = originalLabel;
        }
      }, 1800);
    });
  });

  if (window.location.hash) {
    history.replaceState(
      null,
      "",
      `${window.location.pathname}${window.location.search}`
    );
  }

  nativeScrollMode = !nativeScrollQuery.matches;
  applyInteractionMode();
  setPageAccessibility(true);

  window.PageFlow = Object.freeze({
    enterContentPage,
    returnToHome,
    nextScreen: goToNextScreen,
    get state() {
      return pageState;
    },
    get currentScreen() {
      return currentScreen;
    },
    get nativeScroll() {
      return nativeScrollMode;
    },
  });
})();
