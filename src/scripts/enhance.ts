/**
 * Firefly-Diary — local delight layer.
 * Adds scroll progress, scroll-reveal, a site-wide cursor glow and diary-card tilt.
 * Everything here is progressive enhancement: content stays readable without JS,
 * and nothing moves when the visitor prefers reduced motion.
 */

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

function setupScrollProgress(): void {
	const bar = document.querySelector<HTMLElement>("[data-scroll-progress-bar]");
	const root = document.documentElement;
	let ticking = false;

	const update = () => {
		ticking = false;
		if (bar) {
			const max = root.scrollHeight - window.innerHeight;
			const progress = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
			bar.style.transform = `scaleX(${progress.toFixed(4)})`;
		}
		root.classList.toggle("is-scrolled", window.scrollY > 8);
	};

	const requestUpdate = () => {
		if (ticking) return;
		ticking = true;
		window.requestAnimationFrame(update);
	};

	window.addEventListener("scroll", requestUpdate, { passive: true });
	window.addEventListener("resize", requestUpdate);
	update();
}

function setupReveal(): void {
	if (reduceMotion || !("IntersectionObserver" in window)) return;

	const selectors = [
		".section-head",
		".diary-card",
		".empty-state",
		".about-strip__inner",
		".about-point",
		".cta-banner",
		".about-card",
		".about-code",
		".about-actions",
		".auth-card",
		".auth-aside",
		".studio-hero",
		".site-footer__inner",
	];

	const elements = Array.from(
		new Set(document.querySelectorAll<HTMLElement>(selectors.join(","))),
	).filter((element) => !element.closest(".hero") && !element.closest(".image-toolbar"));

	if (!elements.length) return;

	const observer = new IntersectionObserver(
		(entries) => {
			for (const entry of entries) {
				if (!entry.isIntersecting) continue;
				entry.target.classList.add("is-visible");
				observer.unobserve(entry.target);
			}
		},
		{ rootMargin: "0px 0px -6% 0px", threshold: 0.08 },
	);

	const groupSelectors = [".diary-card", ".about-point", ".about-card"];

	try {
		for (const element of elements) {
			const parent = element.parentElement;
			const groupSelector = groupSelectors.find((selector) => element.matches(selector));
			if (groupSelector && parent) {
				const siblings = Array.from(parent.children).filter((child) =>
					child.matches(groupSelector),
				);
				const index = siblings.indexOf(element);
				if (index >= 0) {
					element.style.setProperty("--reveal-delay", `${Math.min(index, 6) * 65}ms`);
				}
			}
			element.classList.add("reveal");
			observer.observe(element);
		}
	} catch {
		for (const element of elements) element.classList.remove("reveal");
	}

	// Safety net: if the page is hidden in a tab and later printed, never leave
	// something invisible on paper.
	window.addEventListener("beforeprint", () => {
		for (const element of elements) element.classList.add("is-visible");
	});
}

function setupGlobalSpotlight(): void {
	if (!finePointer || reduceMotion) return;
	const glow = document.querySelector<HTMLElement>(".cursor-glow");
	if (!glow) return;

	let frame = 0;
	let clientX = 0;
	let clientY = 0;
	let active = false;

	const paint = () => {
		frame = 0;
		glow.style.setProperty("--glow-x", `${clientX.toFixed(1)}px`);
		glow.style.setProperty("--glow-y", `${clientY.toFixed(1)}px`);
	};

	const show = () => {
		if (active) return;
		active = true;
		glow.classList.add("is-active");
	};

	const hide = () => {
		if (!active) return;
		active = false;
		glow.classList.remove("is-active");
	};

	window.addEventListener(
		"pointermove",
		(event) => {
			if (event.pointerType !== "mouse") return;
			clientX = event.clientX;
			clientY = event.clientY;
			show();
			if (!frame) frame = window.requestAnimationFrame(paint);
		},
		{ passive: true },
	);

	document.addEventListener("mouseleave", hide);
	document.documentElement.addEventListener("mouseleave", hide);
	window.addEventListener("blur", hide);
}

function setupCardTilt(): void {
	if (!finePointer || reduceMotion) return;

	for (const card of Array.from(document.querySelectorAll<HTMLElement>(".diary-card"))) {
		let frame = 0;
		let clientX = 0;
		let clientY = 0;

		const paint = () => {
			frame = 0;
			const rect = card.getBoundingClientRect();
			if (!rect.width || !rect.height) return;
			const x = (clientX - rect.left) / rect.width;
			const y = (clientY - rect.top) / rect.height;
			card.style.setProperty("--mx", `${(x * 100).toFixed(1)}%`);
			card.style.setProperty("--my", `${(y * 100).toFixed(1)}%`);
			card.style.setProperty("--ry", `${((x - 0.5) * 6).toFixed(2)}deg`);
			card.style.setProperty("--rx", `${((0.5 - y) * 6).toFixed(2)}deg`);
		};

		card.addEventListener(
			"pointermove",
			(event) => {
				if (event.pointerType !== "mouse") return;
				clientX = event.clientX;
				clientY = event.clientY;
				if (!frame) frame = window.requestAnimationFrame(paint);
			},
			{ passive: true },
		);

		card.addEventListener("pointerleave", () => {
			if (frame) {
				window.cancelAnimationFrame(frame);
				frame = 0;
			}
			for (const property of ["--rx", "--ry", "--mx", "--my"]) {
				card.style.removeProperty(property);
			}
		});
	}
}

function init(): void {
	setupScrollProgress();
	setupReveal();
	setupGlobalSpotlight();
	setupCardTilt();
}

if (document.readyState === "loading") {
	document.addEventListener("DOMContentLoaded", init, { once: true });
} else {
	init();
}
