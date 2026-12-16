// Hand-written "When to use it" notes for a few icon pages (a pilot, December
// 2026: pages Google had crawled but not indexed, or folded into another icon).
// Each note is checked against the icon's drawing and Google's category and
// keywords, and every related slug must be a real icon (the page drops any that
// isn't). Icons without a note render exactly as before. Remove an entry to undo it.
const font = (names) =>
  `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&icon_names=${names}&display=block" />`;

export default {
  close_fullscreen: {
    text: [
      "Close Fullscreen draws two arrows pointing in toward the center. Use it on a button that shrinks an expanded panel, dialog, card or chart back to its normal size.",
      "Its opposite is Open In Full, the same arrows pointing out. Show one or the other on the same button, depending on the current state. For leaving true full-screen mode, such as in a video player, Google draws Fullscreen and Fullscreen Exit instead.",
    ],
    related: ["open_in_full", "fullscreen", "fullscreen_exit"],
    example: {
      label: "Expand and collapse a panel (HTML)",
      code: `${font("close_fullscreen,open_in_full")}

<style>
  .panel.expanded { position: fixed; inset: 1rem; z-index: 10; }
</style>

<section id="panel" class="panel">
  <button type="button" id="resize" aria-label="Expand panel">
    <span class="material-symbols-outlined" aria-hidden="true">open_in_full</span>
  </button>
  <!-- the panel's content -->
</section>

<script>
  const panel = document.getElementById("panel");
  const button = document.getElementById("resize");
  button.addEventListener("click", () => {
    const expanded = panel.classList.toggle("expanded");
    button.setAttribute("aria-label", expanded ? "Collapse panel" : "Expand panel");
    button.firstElementChild.textContent = expanded ? "close_fullscreen" : "open_in_full";
  });
</script>`,
    },
  },
  arrow_upward: {
    text: [
      "Arrow Upward is a straight arrow pointing up. Common uses are a \"Back to top\" link, an ascending sort indicator in a table header, and an upload or send action.",
      "Arrow Downward is its opposite, for descending sort. For a lighter, chevron-style control such as collapsing a section, use Keyboard Arrow Up.",
    ],
    related: ["arrow_downward", "keyboard_arrow_up"],
    example: {
      label: "Back to top link (HTML)",
      code: `${font("arrow_upward")}

<a href="#top">
  <span class="material-symbols-outlined" aria-hidden="true">arrow_upward</span>
  Back to top
</a>`,
    },
  },
  mobile_lock_portrait: {
    text: [
      "Mobile Lock Portrait is a phone held upright with a padlock on its screen. Google files it under Hardware with keywords such as security, privacy and access, so it suits a locked or protected device: a \"device locked\" status, a phone or app lock setting, or a privacy option.",
      "It shows a locked phone, not a locked screen orientation. Mobile Lock Landscape is the same symbol turned sideways, and Lock is the padlock on its own.",
    ],
    related: ["mobile_lock_landscape", "lock", "lock_open"],
  },
};
