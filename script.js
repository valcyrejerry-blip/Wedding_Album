const $ = selector => document.querySelector(selector);
const root = document.documentElement;
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const sky = $('.sky');
const card = $('.card');
const capture = $('.capture');
const skip = $('.skip');
const paths = [...document.querySelectorAll('.frame path')];
const landscape = matchMedia('(min-aspect-ratio: 1/1)');
function fitBorder() {
  paths[0].setAttribute('d', landscape.matches ? 'M 239 23 H 970 V 735' : 'M 398 23 H 970 V 795');
  paths[1].setAttribute('d', landscape.matches ? 'M 799 971 H 30 V 335' : 'M 730 971 H 30 V 278');
}
fitBorder();
landscape.addEventListener('change', fitBorder);
const tracks = [];
let clock;
let finished = false;
let floating;
let capturing = false;

function addCloud(parent, asset, x, y, width, turn) {
  const image = new Image();
  image.alt = '';
  image.className = 'cloud';
  image.src = 'assets/print/cloud-' + asset + '.webp';
  Object.assign(image.style, {
    left: x + '%', top: y + '%', width: width + '%',
    transform: 'translate(-50%,-50%) rotate(' + turn + 'deg)'
  });
  parent.append(image);
  return image;
}

// Every sheet has an opaque scalloped core with overlapping illustrated edges.
for (const side of ['left', 'right']) {
  const bank = $('.bank.' + side);
  for (let row = 0; row < 7; row++) {
    const edge = 85 + (row % 2) * 5;
    addCloud(bank, [3,2,4][row % 3], side === 'left' ? edge : 100-edge,
      row * 17, 69 + row % 3 * 7, row % 2 ? 7 : -9);
    addCloud(bank, [4,2,3][row % 3], side === 'left' ? 27 : 73,
      row * 19 + 5, 104, row % 2 ? -10 : 8);
  }
}
const wisps = [
  addCloud($('.wisps'), 4, 19, 26, 52, -8),
  addCloud($('.wisps'), 3, 76, 70, 62, 6),
  addCloud($('.wisps'), 2, 48, 102, 72, -4)
];

function track(element, frames, start, duration, easing = 'cubic-bezier(.22,.67,.23,1)') {
  const animation = element.animate(frames, { delay: start, duration, easing, fill: 'both' });
  animation.pause();
  animation.currentTime = 0;
  tracks.push(animation);
}

function reveal(selector, start, duration, extra = {}) {
  track($(selector), [
    { opacity: 0, transform: 'translateY(9px)', clipPath: 'inset(0 0 100% 0)', ...extra },
    { opacity: 1, transform: 'none', clipPath: 'inset(0 0 0% 0)' }
  ], start, duration);
}

function birds() {
  const w = innerWidth, h = innerHeight;
  const flights = [
    [-.14,.33,1.16,.15,.07,580,2810,160],
    [-.24,.41,1.12,.28,.053,720,2970,195],
    [1.12,.28,-.15,.09,.046,900,3000,140],
    [-.18,.49,1.16,.30,.06,1060,3020,180]
  ];
  for (const [x,y,endX,endY,size,start,duration,flap] of flights) {
    const bird = document.createElement('div');
    bird.className = 'bird';
    bird.style.width = Math.min(92,Math.max(24,w*size)) + 'px';
    const direction = endX > x ? 1 : -1;
    bird.style.offsetPath = 'path("M ' + x*w + ' ' + y*h + ' C ' +
      (x + direction*.42)*w + ' ' + (y-.19)*h + ' ' +
      (endX-direction*.44)*w + ' ' + (endY+.12)*h + ' ' + endX*w + ' ' + endY*h + '")';
    bird.style.offsetRotate = '0deg';
    for (const [index, frame] of ['wing-up','wing-down'].entries()) {
      const img = new Image();
      img.alt = '';
      img.src = 'assets/print/' + frame + '.png';
      img.style.transform = 'scaleX(' + direction + ')';
      bird.append(img);
      const wing = img.animate([{opacity: 1-index}, {opacity: index, offset: .5}, {opacity: 1-index}],
        { duration: flap*2, iterations: Infinity, easing: 'steps(1,end)' });
      wing.pause();
      tracks.push(wing);
    }
    $('.flock').append(bird);
    track(bird, [{offsetDistance:'0%'},{offsetDistance:'100%'}],start,duration,'linear');
  }
}

function choreograph() {
  for (const [index, bank] of document.querySelectorAll('.bank').entries()) {
    track(bank, [{transform:'translateX(0)'},{transform:'translateX(' + (index ? 136 : -136) + '%)'}],
      index ? 200 : 120, 2850, 'cubic-bezier(.46,.03,.18,1)');
  }
  for (const [i, cloud] of wisps.entries()) {
    track(cloud, [{translate:'0 0'}, {translate:['-95vw -28vh','95vw 18vh','-75vw 50vh'][i]}],
      130+i*90, 2350+i*100);
  }
  birds();
  reveal('.flower-top',520,1100,{transform:'translate(-12%,-12%)'});
  reveal('.flower-bottom',640,1130,{transform:'translate(12%,12%)',clipPath:'inset(100% 0 0 0)'});
  for (const path of paths) track(path,[{strokeDashoffset:1},{strokeDashoffset:0}],930,1490);
  reveal('.couple',1360,1230);
  reveal('.bride',2010,820,{clipPath:'inset(0 100% 0 0)'});
  reveal('.rings',2460,580);
  reveal('.groom',2680,750,{clipPath:'inset(0 100% 0 0)'});
  reveal('.camera',3020,820,{transform:'translateY(9px) rotate(-3deg)'});
  track($('.divider'),[{clipPath:'inset(0 50%)'},{clipPath:'inset(0 0%)'}],3450,720);
  reveal('.heading',3770,650);
  track($('.subtitle'),[{opacity:0},{opacity:1}],4140,630);
  reveal('.capture',4490,760,{clipPath:'inset(-10px)',transform:'translateY(7px)'});
}

function finish() {
  if (finished) return;
  finished = true;
  const focusCapture = document.activeElement === skip;
  clock?.kill?.();
  for (const animation of tracks) animation.cancel();
  root.classList.remove('opening');
  sky.remove();
  skip.remove();
  card.inert = false;
  if (!motion.matches) {
    floating = $('.camera img').animate([{transform:'translateY(0)'},{transform:'translateY(-3px)'}],
      {duration:2900,direction:'alternate',iterations:Infinity,easing:'ease-in-out'});
  }
  if (focusCapture) capture.focus({preventScroll:true});
}

async function openInvitation() {
  card.inert = true;
  if (motion.matches) return finish();
  choreograph();
  const essential = [...document.images].map(img => img.decode().catch(() => {}));
  await Promise.all(essential);
  if (finished) return;
  if (window.gsap) {
    const playhead = {ms:0};
    clock = gsap.to(playhead,{ms:5300,duration:5.3,ease:'none',
      onUpdate() { for (const animation of tracks) animation.currentTime = playhead.ms; },
      onComplete:finish});
  } else {
    // Keep the same choreography when the external GSAP script is unavailable.
    for (const animation of tracks) animation.play();
    tracks.at(-1).finished.then(finish, () => {});
  }
}

skip.addEventListener('click', finish);
motion.addEventListener('change', () => {
  if (motion.matches) { finish(); floating?.cancel(); }
});
capture.addEventListener('click', async () => {
  if (capturing) return;
  capturing = true;
  const shutters = [...document.querySelectorAll('.shutter i')];
  if (!motion.matches) {
    await Promise.all(shutters.map((blade,i) => blade.animate([
      {transform:'translateY(' + (i ? 110 : -110) + '%) skewY(-5deg)'},
      {transform:'translateY(0) skewY(-5deg)'}
    ],{duration:125,easing:'ease-in'}).finished));
  }
  await $('.flash').animate([{opacity:0},{opacity:1}],
    {duration:motion.matches ? 0 : 150,easing:'ease-out',fill:'forwards'}).finished;
  location.assign(capture.dataset.next || 'camera.html');
  capturing = false;
});
window.addEventListener('pageshow', event => {
  if (event.persisted) for (const transition of document.querySelector(".flash").getAnimations()) transition.cancel();
});
openInvitation().catch(finish);




