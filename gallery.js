(() => {
  "use strict";

  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];

  const PROJECTS = [
    {
      label: "AI AGENT",
      title: "工业安全合规智能巡检 Agent",
      description:
        "融合 YOLOv8 视觉感知、LangChain ReAct Agent 与 Gradio 交互，完成自然语言指令、逐人安全帽判定、红绿框可视化与中文巡检报告的完整闭环。",
      result: "验证集 mAP@50 77.0% · GPU 单图推理约 2.1 ms · 支持结构化巡检结论",
      cover: "assets/project-01-cover.webp",
      detail: "资料/素材/project-01-成果图.webp",
      videoPage: "video.html?project=01",
      tags: ["Python", "YOLOv8", "LangChain", "Gradio"],
      url: "https://github.com/xXNighty/yolo-llm-safety-inspector",
    },
    {
      label: "ROS2 ROBOT",
      title: "室内巡检机器人调度系统",
      description:
        "基于 ROS2 Humble 构建接口、控制、仿真、可视化四层解耦系统，以四状态调度状态机和转向优先策略驱动环形巡检。",
      result: "IDLE / MOVING / WAITING / COMPLETE 四状态闭环 · Gazebo + RViz2 双模式",
      cover: "assets/project-02-cover.webp",
      detail: "assets/project-02-cover.webp",
      videoPage: "",
      tags: ["ROS2 Humble", "Gazebo", "RViz2", "Python"],
      url: "https://github.com/xXNighty/Indoor-inspection-robot-scheduling-system",
    },
  ];

  const N = PROJECTS.length;
  const COPIES = 15;
  const TOTAL = N * COPIES;
  const CARD_W = 0.174;
  const GAP = 0.0046;
  const PITCH = CARD_W + GAP;
  const MOBILE_CARD_W = 0.31;
  const MOBILE_GAP = 0.022;
  const MOBILE_PITCH = MOBILE_CARD_W + MOBILE_GAP;
  const CROSS_VIDEO = "assets/cross-orbit.mp4";

  let HOME_ACTIVE = true;
  let overlayOpen = false;
  let mediaViewerOpen = false;
  let currentProject = null;

  /* ------------------------------------------------------------------------
     Background and cards: original curved WebGL strip
     ------------------------------------------------------------------------ */
  const PALS = [
    [0.055, 0.055, 0.065],
    [0.085, 0.05, 0.06],
    [0.059, 0.055, 0.078],
    [0.08, 0.075, 0.05],
    [0.05, 0.06, 0.09],
  ];
  const PALETTE_ACCENTS = [
    ["#b7b9c4", "183, 185, 196"],
    ["#ff687c", "255, 104, 124"],
    ["#72e6a6", "114, 230, 166"],
    ["#f3d86b", "243, 216, 107"],
    ["#73a8ff", "115, 168, 255"],
  ];
  let BASE = PALS[2].slice();
  let BASE_T = PALS[2].slice();

  const bgScene = new THREE.Scene();
  const bgCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const bgMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uT: { value: 0 },
      uRes: { value: new THREE.Vector2(1, 1) },
      uBase: { value: new THREE.Vector3(...BASE) },
    },
    vertexShader:
      "varying vec2 v;void main(){v=uv;gl_Position=vec4(position,1.);}",
    fragmentShader: `precision highp float;varying vec2 v;uniform float uT;uniform vec2 uRes;uniform vec3 uBase;
      float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
      void main(){
        vec2 p=v;float ar=uRes.x/uRes.y;
        vec3 col=uBase*(1.+.25*(1.-length((p-.5)*vec2(ar,1.))));
        col+=(hash(p*uRes+fract(uT))-.5)*.012;
        gl_FragColor=vec4(col,1.);
      }`,
  });
  bgScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bgMaterial));

  const canvas = $("#gl");
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
  });
  renderer.setClearColor(0x0f0e14, 1);
  renderer.autoClear = false;

  /* ------------------------------------------------------------------------
     Glass-rim post-process: rounded refraction + RGB dispersion + edge lights
     This shader is retained from experiments-gallery.html.
     ------------------------------------------------------------------------ */
  const renderTarget = new THREE.WebGLRenderTarget(4, 4, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
  const postScene = new THREE.Scene();
  const postMaterial = new THREE.ShaderMaterial({
    uniforms: {
      tS: { value: renderTarget.texture },
      uRes: { value: new THREE.Vector2(1, 1) },
      uT: { value: 0 },
      uMob: { value: 0 },
    },
    vertexShader:
      "varying vec2 v;void main(){v=uv;gl_Position=vec4(position,1.);}",
    fragmentShader: `precision highp float;varying vec2 v;uniform sampler2D tS;uniform vec2 uRes;uniform float uT;uniform float uMob;
      float sdRR(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
      float D(vec2 px){float m=min(uRes.x,uRes.y);return -sdRR(px-uRes*.5,uRes*.5,m*.22);}
      void main(){
        vec2 px=v*uRes;float m=min(uRes.x,uRes.y);
        float d=D(px);
        float e=1.;
        vec2 g=vec2(D(px+vec2(e,0.))-D(px-vec2(e,0.)),D(px+vec2(0.,e))-D(px-vec2(0.,e)));
        vec2 n=length(g)>1e-4?-normalize(g):vec2(0.);
        float mob=step(.5,uMob);
        float rim=m*.17*mix(1.,.64,mob)*(1.+.3*smoothstep(.25,0.,v.y));
        float t=clamp(1.-d/rim,0.,1.);
        vec2 off=-n*pow(t,2.)*rim*mix(.46,.31,mob);
        vec2 tg=vec2(-n.y,n.x);
        float tangentSpread=mix(.003,.00165,mob);
        float rgbSpread=mix(1.,.62,mob);
        vec3 col=vec3(0.);
        for(int i=-2;i<=2;i++){
          float f=float(i)/2.;
          vec2 b=tg*f*pow(t,3.)*m*tangentSpread;
          col.r+=texture2D(tS,(px+off*(1.+.06*rgbSpread)+b)/uRes).r;
          col.g+=texture2D(tS,(px+off*1.00+b)/uRes).g;
          col.b+=texture2D(tS,(px+off*(1.-.06*rgbSpread)+b)/uRes).b;
        }
        col/=5.;
        float ang=atan((px.y-uRes.y*.5)/uRes.y,(px.x-uRes.x*.5)/uRes.x);
        float T=uT;
        float lr=.5+.5*(.62*sin(ang*2.+T*.55)+.38*sin(ang*3.-T*.41+1.7));
        float lg=.5+.5*(.62*sin(ang*2.-T*.47+2.3)+.38*sin(ang*1.-T*.33+4.1));
        float lb=.5+.5*(.62*sin(ang*1.+T*.38+4.6)+.38*sin(ang*3.+T*.52+.9));
        vec3 L=vec3(smoothstep(.32,.9,lr),smoothstep(.32,.9,lg),smoothstep(.32,.9,lb));
        float ex=min(px.x,uRes.x-px.x)/(uRes.x*.12);
        float eyb=px.y/(uRes.y*.19);
        float eyt=(uRes.y-px.y)/(uRes.y*.09);
        float k=clamp(min(ex,min(eyb,eyt)),0.,1.);
        float mask=pow(1.-k,1.7);
        L.g*=1.-.65*L.r;
        vec3 light=L+vec3(.16,.15,.34);
        light=mix(light,vec3(dot(light,vec3(.333))),.12);
        col+=light*mask*.34;
        gl_FragColor=vec4(col,1.);
      }`,
  });
  postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMaterial));

  const cardScene = new THREE.Scene();
  let cardCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10);

  const vertexShader = `uniform float uX;uniform vec2 uRes;uniform float uCW;uniform float uGrid;uniform vec4 uGR;uniform float uS;uniform float uMob;
    varying vec2 vUv;
    void main(){
      vUv=uv;
      float W=uRes.x,H=uRes.y;
      float xv=(uX+(uv.x-.5)*uCW*uS)*W;
      float dxn=xv/W;
      float xs=xv;
      float k=uMob>0.5?1.6:1.;
      float topY=H*((uMob>0.5?.26:.217)-.03*smoothstep(.3,.45,abs(dxn)*k));
      float botY=H*((uMob>0.5?.6:.659)-.135*smoothstep(.12,.39,abs(uX)*k));
      float cy=(topY+botY)*.5;
      float hh=(botY-topY)*.5*uS;
      float y=mix(cy+hh,cy-hh,uv.y);
      vec2 cyl=vec2(xs,H*.5-y);
      vec2 grd=vec2(uGR.x+(uv.x-.5)*uGR.z,uGR.y+(uv.y-.5)*uGR.w);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(mix(cyl,grd,uGrid),0.,1.);
    }`;

  const fragmentShader = `precision highp float;uniform sampler2D uTex;uniform float uRev;uniform float uSeed;uniform float uL;uniform float uHov;uniform vec2 uSize;
    varying vec2 vUv;
    float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float rb(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
    void main(){
      vec2 cell=floor(vUv*vec2(5.,7.));
      float r=h(cell+uSeed)*.92+.04;
      float covered=step(uRev,r);
      vec3 col=texture2D(uTex,vUv).rgb;
      float edgeB=step(uRev-.12,r)*(1.-covered);
      vec3 px=texture2D(uTex,(cell+.5)/vec2(5.,7.)).rgb;
      col=mix(col,px*.8,edgeB*.85);
      col=mix(col,vec3(.043,.043,.058),covered);
      col=mix(vec3(.05),col,uL);
      col*=1.+uHov*.08;
      vec2 p=(vUv-.5)*uSize;
      float d=rb(p,uSize*.5,uSize.x*.048);
      gl_FragColor=vec4(col,1.-smoothstep(-.8,.8,d));
    }`;

  const textureLoader = new THREE.TextureLoader();
  textureLoader.setCrossOrigin(undefined);
  const cards = [];

  for (let i = 0; i < TOTAL; i += 1) {
    const projectIndex = i % N;
    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: true,
      uniforms: {
        uTex: { value: null },
        uX: { value: 0 },
        uRes: { value: new THREE.Vector2(1, 1) },
        uCW: { value: CARD_W },
        uGrid: { value: 0 },
        uGR: { value: new THREE.Vector4() },
        uS: { value: 1 },
        uMob: { value: 0 },
        uRev: { value: 0 },
        uSeed: { value: i * 7.31 },
        uL: { value: 0 },
        uHov: { value: 0 },
        uSize: { value: new THREE.Vector2(100, 140) },
      },
    });
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1, 48, 1),
      material
    );
    mesh.frustumCulled = false;
    cardScene.add(mesh);

    const label = document.createElement("span");
    label.textContent = PROJECTS[projectIndex].label;
    $("#labels").appendChild(label);

    cards.push({
      i,
      k: projectIndex,
      material,
      label,
      rev: 0,
      revT: 0,
      vis: false,
      hover: 0,
      hoverTarget: 0,
    });
  }

  function loadProjectCover(index, attempt = 0) {
    const project = PROJECTS[index];
    const source =
      window.GALLERY_TEXTURES?.[project.cover] || project.cover;

    textureLoader.load(
      source,
      (texture) => {
        texture.minFilter = THREE.LinearFilter;
        texture.magFilter = THREE.LinearFilter;
        cards.forEach((card) => {
          if (card.k !== index) return;
          card.material.uniforms.uTex.value = texture;
          card.material.uniforms.uL.value = 1;
        });
        document.body.dataset.galleryTextureLoaded =
          String(
            Number(document.body.dataset.galleryTextureLoaded || 0) + 1
          );
      },
      undefined,
      () => {
        // Retry transient local-server failures so a single failed request
        // cannot leave every copy of a project card permanently black.
        if (attempt < 2) {
          window.setTimeout(() => loadProjectCover(index, attempt + 1), 350);
          return;
        }
        document.body.dataset.galleryTextureError =
          `${document.body.dataset.galleryTextureError || ""}${index}`;
      }
    );
  }

  PROJECTS.forEach((_, index) => loadProjectCover(index));

  function viewportWidth() {
    return window.innerWidth;
  }

  function viewportHeight() {
    return window.innerHeight;
  }

  let isMobile = false;
  const activeCardWidth = () => (isMobile ? MOBILE_CARD_W : CARD_W);
  const activePitch = () => (isMobile ? MOBILE_PITCH : PITCH);

  function resize() {
    const width = viewportWidth();
    const height = viewportHeight();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    isMobile = width < 760;
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    renderTarget.setSize(Math.round(width * dpr), Math.round(height * dpr));
    postMaterial.uniforms.uRes.value.set(width * dpr, height * dpr);
    bgMaterial.uniforms.uRes.value.set(width, height);
    cardCamera = new THREE.OrthographicCamera(
      -width / 2,
      width / 2,
      height / 2,
      -height / 2,
      -10,
      10
    );
  }

  resize();
  window.addEventListener("resize", resize);

  /* ------------------------------------------------------------------------
     Curved-strip motion and input
     ------------------------------------------------------------------------ */
  let pos = 0;
  let target = 0;
  let drag = null;
  let grid = 0;
  let gridTarget = 0;
  let center = -1;
  let previousPos = 0;
  let speed = 0;

  const wrapX = (x) => {
    const span = TOTAL * activePitch();
    return ((((x + span / 2) % span) + span) % span) - span / 2;
  };

  canvas.addEventListener("pointerdown", (event) => {
    if (!HOME_ACTIVE) return;
    drag = { x: event.clientX, target, moved: false };
    canvas.setPointerCapture(event.pointerId);
  });

  canvas.addEventListener("pointermove", (event) => {
    if (!drag || !HOME_ACTIVE) return;
    const dx = event.clientX - drag.x;
    if (Math.abs(dx) > 4) drag.moved = true;
    target = drag.target - (dx / window.innerWidth) * 1.1;
  });

  canvas.addEventListener("pointerup", (event) => {
    if (!drag) return;
    const previousDrag = drag;
    drag = null;
    if (!previousDrag.moved && HOME_ACTIVE) {
      const card = pickCard(event.clientX, event.clientY);
      if (card) openProject(card);
    }
  });

  canvas.addEventListener("pointercancel", () => {
    drag = null;
  });

  window.addEventListener("keydown", (event) => {
    if (!HOME_ACTIVE) return;
    if (mediaViewerOpen) {
      if (event.key === "Escape") closeMediaViewer();
      return;
    }
    if (overlayOpen) {
      if (event.key === "Escape") closeOverlay();
      return;
    }
    if (event.key === "ArrowRight") {
      const pitch = activePitch();
      target = Math.round(target / pitch + 1) * pitch;
    }
    if (event.key === "ArrowLeft") {
      const pitch = activePitch();
      target = Math.round(target / pitch - 1) * pitch;
    }
  });

  const smoothStep = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

  function cardPoint(card, u, v) {
    const width = viewportWidth();
    const height = viewportHeight();
    const uniforms = card.material.uniforms;
    const xViewport =
      (uniforms.uX.value +
        (u - 0.5) * uniforms.uCW.value * uniforms.uS.value) *
      width;
    const distance = xViewport / width;
    const factor = isMobile ? 1.6 : 1;
    const top =
      height *
      ((isMobile ? 0.26 : 0.217) -
        0.03 * smoothStep(0.3, 0.45, Math.abs(distance) * factor));
    const bottom =
      height *
      ((isMobile ? 0.6 : 0.659) -
        0.135 *
          smoothStep(
            0.12,
            0.39,
            Math.abs(uniforms.uX.value) * factor
          ));
    const centerY = (top + bottom) / 2;
    const halfHeight = ((bottom - top) / 2) * uniforms.uS.value;
    const y = centerY - halfHeight + (1 - v) * 2 * halfHeight;
    const gridAmount = uniforms.uGrid.value;
    const gridX =
      width / 2 +
      uniforms.uGR.value.x +
      (u - 0.5) * uniforms.uGR.value.z;
    const gridY =
      height / 2 -
      (uniforms.uGR.value.y + (v - 0.5) * uniforms.uGR.value.w);
    return [
      width / 2 + xViewport + (gridX - (width / 2 + xViewport)) * gridAmount,
      y + (gridY - y) * gridAmount,
    ];
  }

  function pickCard(x, y) {
    let best = null;

    cards.forEach((card) => {
      if (grid >= 0.5 && card.i >= N) return;
      if (!card.vis && grid < 0.5) return;
      const topLeft = cardPoint(card, 0, 1);
      const bottomRight = cardPoint(card, 1, 0);
      if (
        x >= Math.min(topLeft[0], bottomRight[0]) &&
        x <= Math.max(topLeft[0], bottomRight[0]) &&
        y >= topLeft[1] &&
        y <= bottomRight[1]
      ) {
        best = card;
      }
    });

    return best;
  }

  /* ------------------------------------------------------------------------
     Title scramble
     ------------------------------------------------------------------------ */
  const CHARACTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const randomCode = (length) =>
    Array.from(
      { length },
      () => CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)]
    ).join("");
  let titleFrame = 0;

  function codeLike() {
    const first = [2, 3, 3, 2][Math.floor(Math.random() * 4)];
    const second = [3, 4, 3, 4][Math.floor(Math.random() * 4)];
    return `${randomCode(first)} ${randomCode(second)}`;
  }

  /* ------------------------------------------------------------------------
     Original interaction skeleton
     ------------------------------------------------------------------------ */
  let sfxEnabled = false;
  let audioContext = null;

  function blip(frequency, duration = 0.04, volume = 0.03) {
    if (!sfxEnabled) return;
    try {
      audioContext ||= new (
        window.AudioContext || window.webkitAudioContext
      )();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = "square";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(volume, audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        audioContext.currentTime + duration
      );
      oscillator.connect(gain).connect(audioContext.destination);
      oscillator.start();
      oscillator.stop(audioContext.currentTime + duration);
    } catch {
      // SFX remains a visual toggle when WebAudio is unavailable.
    }
  }

  $("#f1").addEventListener("click", () => {
    sfxEnabled = !sfxEnabled;
    $("#f1").setAttribute("aria-pressed", String(sfxEnabled));
    blip(660, 0.1, 0.05);
  });

  $("#navGrid").addEventListener("click", () => {
    gridTarget = gridTarget ? 0 : 1;
    $("#navGrid").classList.toggle("on", Boolean(gridTarget));
    cards.forEach((card) => {
      card.rev = 0;
      card.revT = performance.now();
    });
  });

  let toastTimer = 0;
  function showToast(message) {
    const toast = $("#toast");
    toast.textContent = message;
    toast.classList.add("on");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("on"), 1800);
  }

  $("#navWork").addEventListener("click", () =>
    showToast("AI.EXP — 2 个公开项目")
  );
  $("#navAbout").addEventListener("click", () =>
    showToast("唐嘉杰 · AI 应用 / 视觉算法 / Agent 落地")
  );
  $("#navTalk").addEventListener("click", () =>
    showToast("3439315548@qq.com · 微信 DreamurrDust45")
  );

  $$("#pal button").forEach((button) => {
    button.addEventListener("click", () => {
      $$("#pal button").forEach((item) =>
        item.classList.toggle("on", item === button)
      );
      const paletteIndex = Number(button.dataset.p);
      BASE_T = PALS[paletteIndex].slice();
      document.documentElement.style.setProperty(
        "--accent",
        PALETTE_ACCENTS[paletteIndex][0]
      );
      document.documentElement.style.setProperty(
        "--accent-rgb",
        PALETTE_ACCENTS[paletteIndex][1]
      );
      blip(520, 0.06, 0.025);
    });
  });

  $("#cross").addEventListener("click", () => {
    target += activePitch() * (3 + Math.floor(Math.random() * 4));
    blip(220, 0.2);
  });

  /* ------------------------------------------------------------------------
     Project detail overlay
     ------------------------------------------------------------------------ */
  $("#ovBlocks").innerHTML = "<i></i>".repeat(35);
  const overlayImage = $("#ovI");
  const overlayImageFrame = $("#ovImg");
  const expandButton = $("#ovExpand");
  const videoButton = $("#ovVideo");
  const mediaViewer = $("#mediaViewer");
  const mediaImage = $("#mediaImage");
  const mediaCaption = $("#mediaCaption");

  function imageNeedsExpansion() {
    if (!overlayImage.naturalWidth || !overlayImage.naturalHeight) return false;
    const imageRatio = overlayImage.naturalWidth / overlayImage.naturalHeight;
    const frameRatio =
      overlayImageFrame.clientWidth / overlayImageFrame.clientHeight;
    return Math.abs(imageRatio - frameRatio) / frameRatio > 0.04;
  }

  function updateExpandButton() {
    expandButton.hidden = !imageNeedsExpansion();
  }

  overlayImage.addEventListener("load", updateExpandButton);
  overlayImage.addEventListener("error", () => {
    expandButton.hidden = true;
  });

  function stopMediaViewer() {
    mediaImage.removeAttribute("src");
  }

  function closeMediaViewer() {
    mediaViewerOpen = false;
    mediaViewer.classList.remove("on", "showing-image", "showing-video");
    stopMediaViewer();
  }

  function openImageViewer(source, caption, altText) {
    stopMediaViewer();
    mediaViewerOpen = true;
    mediaImage.src = source;
    mediaImage.alt = altText;
    mediaCaption.textContent = caption;
    mediaViewer.classList.remove("showing-video");
    mediaViewer.classList.add("on", "showing-image");
  }

  function openProject(card) {
    const project = PROJECTS[card.k];
    currentProject = project;
    overlayOpen = true;
    expandButton.hidden = true;
    overlayImage.src = project.detail;
    overlayImage.alt = `${project.title} 项目详情`;
    if (overlayImage.complete) {
      requestAnimationFrame(updateExpandButton);
    }
    $("#ovK").textContent = `PROJECT 0${card.k + 1}`;
    $("#ovH").textContent = project.title;
    $("#ovP").textContent = project.description;
    $("#ovResult").textContent = project.result;
    $("#ovL").href = project.url;
    videoButton.hidden = !project.videoPage;
    videoButton.href = project.videoPage || "video.html?project=01";
    $("#ovTags").replaceChildren(
      ...project.tags.map((tag) => {
        const item = document.createElement("span");
        item.textContent = tag;
        return item;
      })
    );
    $("#ov").classList.add("on");

    [...$("#ovBlocks").children].forEach((block) => {
      block.getAnimations().forEach((animation) => animation.cancel());
      block.animate(
        [{ opacity: 1 }, { opacity: 0 }],
        {
          duration: 1000,
          delay: 300 + Math.random() * 700,
          fill: "forwards",
        }
      );
    });
    blip(440, 0.12);
  }

  function closeOverlay() {
    overlayOpen = false;
    $("#ov").classList.remove("on");
  }

  $("#ovX").addEventListener("click", closeOverlay);
  expandButton.addEventListener("click", () => {
    if (!currentProject) return;
    openImageViewer(
      currentProject.detail,
      `${currentProject.title} / 完整成果图`,
      `${currentProject.title} 完整成果图`
    );
  });
  $("#mediaClose").addEventListener("click", closeMediaViewer);
  mediaViewer.addEventListener("click", (event) => {
    if (event.target === mediaViewer) closeMediaViewer();
  });

  /* ------------------------------------------------------------------------
     Desktop uses the template video; mobile uses the page-embedded SVG cross
     so transparent video never turns into a black rectangle on phones.
     ------------------------------------------------------------------------ */
  const crossVideo = $("#crossV");

  function usesEmbeddedCross() {
    return (
      isMobile ||
      window.matchMedia("(pointer: coarse)").matches ||
      (window.matchMedia("(hover: none)").matches &&
        navigator.maxTouchPoints > 0)
    );
  }

  crossVideo.addEventListener("loadeddata", () => {
    if (usesEmbeddedCross()) return;
    $("#cross").classList.add("video-ready");
    crossVideo.play().catch(() => {});
  });
  crossVideo.addEventListener("error", () => {
    $("#cross").classList.remove("video-ready");
  });

  function configureCrossMedia() {
    if (usesEmbeddedCross()) {
      crossVideo.pause();
      if (crossVideo.getAttribute("src")) {
        crossVideo.removeAttribute("src");
        crossVideo.load();
      }
      $("#cross").classList.remove("video-ready");
      return;
    }

    if (!crossVideo.getAttribute("src")) {
      crossVideo.src = CROSS_VIDEO;
      crossVideo.load();
    }
    crossVideo.play().catch(() => {
      window.addEventListener(
        "pointerdown",
        () => {
          if (!usesEmbeddedCross()) crossVideo.play().catch(() => {});
        },
        { once: true }
      );
    });
  }

  window.addEventListener("resize", configureCrossMedia);
  configureCrossMedia();

  window.addEventListener("pointermove", (event) => {
    if (!HOME_ACTIVE) {
      canvas.style.cursor = "";
      return;
    }
    const overCard = event.target === canvas && pickCard(event.clientX, event.clientY);
    cards.forEach((card) => {
      card.hoverTarget = card === overCard ? 1 : 0;
    });
    canvas.style.cursor = overCard ? "pointer" : "";
  });

  window.addEventListener("portfolio:page-change", (event) => {
    HOME_ACTIVE = event.detail.activeHome !== false;
    if (!HOME_ACTIVE) {
      closeMediaViewer();
      closeOverlay();
    }
  });

  /* ------------------------------------------------------------------------
     Render loop
     ------------------------------------------------------------------------ */
  let lastTime = 0;
  let introTime = 0;

  function renderFrame() {
    const now = performance.now();
    const delta = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 0;
    lastTime = now;
    introTime += delta;

    pos += (target - pos) * (1 - Math.pow(1 - 0.12, delta * 30));
    speed = pos - previousPos;
    previousPos = pos;
    grid += (gridTarget - grid) * (1 - Math.pow(0.88, delta * 60));

    for (let channel = 0; channel < 3; channel += 1) {
      BASE[channel] += (BASE_T[channel] - BASE[channel]) * 0.05;
    }
    bgMaterial.uniforms.uBase.value.set(...BASE);
    bgMaterial.uniforms.uT.value = now / 1000;

    const width = viewportWidth();
    const height = viewportHeight();
    const pitch = activePitch();
    const cardWidth = activeCardWidth();
    let nearest = 1e9;
    let nearestIndex = 0;

    cards.forEach((card) => {
      const uniforms = card.material.uniforms;
      const x = wrapX(card.i * pitch - pos);
      const visible = Math.abs(x) < (isMobile ? 0.82 : 0.62);

      if (visible && !card.vis) {
        card.rev = 0;
        card.revT = now + Math.random() * 120;
      }
      card.vis = visible;
      card.rev = Math.max(0, Math.min(1, (now - card.revT) / 750));
      // The curved-strip home view must never depend on animation-frame timing
      // to uncover its textures. Block reveal is retained for LIST/GRID only.
      uniforms.uRev.value = grid < 0.5 ? 1 : card.rev;
      uniforms.uX.value = x;
      uniforms.uRes.value.set(width, height);
      uniforms.uCW.value = cardWidth;
      uniforms.uMob.value = isMobile ? 1 : 0;
      card.hover += (card.hoverTarget - card.hover) * 0.15;
      uniforms.uS.value = 1 + card.hover * 0.015;
      uniforms.uHov.value = card.hover;

      const gridWidth = width * (isMobile ? 0.27 : 0.16);
      const gridHeight = gridWidth / 0.68;
      const gridGap = width * (isMobile ? 0.035 : 0.025);
      const horizontalOffset =
        (card.k - (N - 1) / 2) * (gridWidth + gridGap) +
        (card.i >= N ? width * 4 : 0);
      uniforms.uGR.value.set(
        horizontalOffset,
        height * 0.05,
        gridWidth,
        gridHeight
      );
      uniforms.uGrid.value = grid;

      const topLeft = cardPoint(card, 0, 1);
      const bottomRight = cardPoint(card, 1, 0);
      uniforms.uSize.value.set(
        Math.abs(bottomRight[0] - topLeft[0]),
        Math.abs(bottomRight[1] - topLeft[1])
      );

      if (Math.abs(x) < Math.abs(nearest)) {
        nearest = x;
        nearestIndex = card.i;
      }

      const topRight = cardPoint(card, 1, 1);
      const show = grid < 0.5 ? visible : card.i < N;
      card.label.style.display = show ? "" : "none";
      if (show) {
        const angle =
          (Math.atan2(topRight[1] - topLeft[1], topRight[0] - topLeft[0]) *
            180) /
          Math.PI;
        card.label.style.transform = `translate(${topLeft[0] + 2}px,${
          topLeft[1] -
          (card.labelHeight || (card.labelHeight = card.label.offsetHeight)) -
          height * 0.006
        }px) rotate(${angle}deg)`;
        card.label.style.opacity = "1";
      }
    });

    const moving = Math.abs(target - pos) > 0.004;
    titleFrame += 1;
    if (moving && titleFrame % 3 === 0) {
      $("#title").textContent = codeLike();
    }

    if (nearestIndex !== center) {
      center = nearestIndex;
      blip(1400, 0.025, 0.02);
      $("#rule i").style.left =
        (cards[nearestIndex].k / Math.max(1, N - 1)) * 100 + "%";
    }
    if (!moving) {
      const label = PROJECTS[cards[center].k].label;
      if ($("#title").textContent !== label) $("#title").textContent = label;
    }

    ["#title", "#rule", "#cross"].forEach((selector) => {
      $(selector).style.opacity = String(
        1 - Math.min(1, grid * 1.7)
      );
    });

    postMaterial.uniforms.uT.value = now / 1000;
    postMaterial.uniforms.uMob.value = isMobile ? 1 : 0;
    renderer.setRenderTarget(renderTarget);
    renderer.clear();
    renderer.render(bgScene, bgCamera);
    renderer.render(cardScene, cardCamera);
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(postScene, bgCamera);
    document.body.dataset.galleryReady = "true";
    requestAnimationFrame(renderFrame);
  }

  document.fonts.ready.then(() => requestAnimationFrame(renderFrame));

  window.GalleryFX = Object.freeze({
    setHomeActive(active) {
      HOME_ACTIVE = Boolean(active);
    },
    get centerProject() {
      return center >= 0 ? PROJECTS[cards[center].k] : null;
    },
  });
})();
