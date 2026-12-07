// =====================================================================
//  nav.js – slide bar, swiping between screens, small pop-up messages
// =====================================================================

const pager = document.querySelector(".pager");
const tabButtons = document.querySelectorAll(".tabs button");
const indicator = document.querySelector(".tab-indicator");
let currentScreen = 0;   // the app always opens on "Today"

// How long the slide takes when you tap a tab (milliseconds).
// Bigger number = slower slide. 1000 = 1 second.
const SWITCH_DURATION = 450;

// Tap a tab -> slide to that screen
tabButtons.forEach(btn => {
  btn.addEventListener("click", () => slideTo(Number(btn.dataset.index)));
});

function slideTo(index) {
  const from = pager.scrollLeft;
  const to = index * pager.clientWidth;
  const startTime = performance.now();

  pager.style.scrollSnapType = "none";        // let the animation move freely

  function step(now) {
    const t = Math.min((now - startTime) / SWITCH_DURATION, 1);
    const eased = 1 - Math.pow(1 - t, 3);     // fast start, gentle stop
    pager.scrollLeft = from + (to - from) * eased;
    if (t < 1) {
      requestAnimationFrame(step);
    } else {
      pager.style.scrollSnapType = "";        // swiping snaps to pages again
    }
  }
  requestAnimationFrame(step);
}

// While swiping -> move the white line along with your finger
pager.addEventListener("scroll", () => {
  const position = pager.scrollLeft / pager.clientWidth;
  indicator.style.transform = `translateX(${position * 100}%)`;

  const current = Math.round(position);
  tabButtons.forEach((btn, i) => btn.classList.toggle("active", i === current));
  currentScreen = current;
});

// Keep the same screen when the phone is rotated
window.addEventListener("resize", () => {
  pager.scrollLeft = currentScreen * pager.clientWidth;
});

// Small message at the bottom, e.g. "Saved"
function toast(message) {
  const el = document.getElementById("toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove("show"), 2000);
}
