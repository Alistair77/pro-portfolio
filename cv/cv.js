// CV viewer: any [data-cv-open] button opens the CV in a dialog on the page; Expand toggles full screen.
(() => {
  const viewer = document.querySelector(".cv-viewer");
  if (!viewer) return;
  const expand = viewer.querySelector(".cv-expand");
  const pages = viewer.querySelector(".cv-pages");

  function setExpanded(on) {
    viewer.classList.toggle("is-expanded", on);
    expand.setAttribute("aria-pressed", String(on));
    expand.textContent = on ? "Shrink" : "Expand";
  }

  for (const button of document.querySelectorAll("[data-cv-open]")) {
    button.addEventListener("click", () => {
      setExpanded(false);
      pages.scrollTop = 0;
      viewer.showModal();
    });
  }
  expand.addEventListener("click", () => setExpanded(!viewer.classList.contains("is-expanded")));
  viewer.querySelector(".cv-close").addEventListener("click", () => viewer.close());
  // A click on the dimmed backdrop (outside the box) closes it, like the project panel.
  viewer.addEventListener("click", event => {
    if (event.target !== viewer) return;
    const box = viewer.getBoundingClientRect();
    const outside = event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
    if (outside) viewer.close();
  });
})();
