/**
 * Firefly-Diary — local delight layer.
 * Adds scroll progress, scroll-reveal, hero spotlight, collage tilt and card tilt.
 * Everything here is progressive enhancement: content stays readable without JS,
 * and nothing moves when the visitor prefers reduced motion.
 */

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

function setupScrollProgress(): void {
	const bar = document.querySelector<HTMLElement>("[data-scroll-progress-bar]");
	const root = document.documentElement;

	const update = () => {
		const max = root.scrollHeight - window.innerHeight;
		const progress = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
		if (bar) bar.style.transform = `scaleX(${progress.toFixed(4)})`;
		root.classList.toggle("is-scrolled", window.scrollY > 8);
	};

	let ticking = false;
	const requestUpdate = () => {
		if (ticking) return;
		ticking = true;
		window.requestAnimationFrame(() => {
			ticking = false;
			update();
		});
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
		".stat-card",
		".folder-card",
		".desk-item",
		".site-footer__inner",
	];

	const elements = Array.from(
		new Set(document.querySelectorAll<HTMLElement>(selectors.join(","))),
	).filter(
		(element) =>
			!element.closest(".hero") &&
			!element.closest(".image-toolbar") &&
			!element.closest(".editor-shell"),
	);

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

	const groupSelectors = [".diary-card", ".about-point", ".about-card", ".stat-card", ".folder-card", ".desk-item"];

	try {
		for (const element of elements) {
			const parent = element.parentElement;
			const groupSelector = groupSelectors.find((selector) => element.matches(selector));
			if (groupSelector && parent) {
				const siblings = Array.from(parent.children).filter((child) => child.matches(groupSelector));
				const index = siblings.indexOf(element);
				if (index >= 0) {
					element.style.setProperty("--reveal-delay", `${Math.min(index, 7) * 70}ms`);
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

function setupHeroSpotlight(): void {
	if (!finePointer || reduceMotion) return;
	const hero = document.querySelector<HTMLElement>(".hero");
	if (!hero) return;

	let frame = 0;
	let clientX = 0;
	let clientY = 0;

	const paint = () => {
		frame = 0;
		const rect = hero.getBoundingClientRect();
		if (!rect.width || !rect.height) return;
		const x = (clientX - rect.left) / rect.width;
		const y = (clientY - rect.top) / rect.height;
		hero.style.setProperty("--spot-x", `${(x * 100).toFixed(2)}%`);
		hero.style.setProperty("--spot-y", `${(y * 100).toFixed(2)}%`);
	};

	hero.addEventListener(
		"pointermove",
		(event) => {
			if (event.pointerType !== "mouse") return;
			clientX = event.clientX;
			clientY = event.clientY;
			if (!frame) frame = window.requestAnimationFrame(paint);
		},
		{ passive: true },
	);
}

function setupCollageTilt(): void {
	if (!finePointer || reduceMotion) return;
	const hero = document.querySelector<HTMLElement>(".hero");
	if (!hero) return;

	const cards = Array.from(
		hero.querySelectorAll<HTMLElement>(".memo-card, .mini-swatch-card, .mini-font-card"),
	);
	if (!cards.length) return;
	for (const card of cards) card.dataset.tilt = "true";

	let frame = 0;
	let clientX = 0;
	let clientY = 0;

	const paint = () => {
		frame = 0;
		const rect = hero.getBoundingClientRect();
		if (!rect.width || !rect.height) return;
		const x = (clientX - rect.left) / rect.width - 0.5;
		const y = (clientY - rect.top) / rect.height - 0.5;
		for (const card of cards) {
			card.style.setProperty("--tilt-x", `${(y * -6).toFixed(2)}deg`);
			card.style.setProperty("--tilt-y", `${(x * 8).toFixed(2)}deg`);
			card.style.setProperty("--par-x", `${(x * -14).toFixed(2)}px`);
			card.style.setProperty("--par-y", `${(y * -10).toFixed(2)}px`);
		}
	};

	const reset = () => {
		if (frame) {
			window.cancelAnimationFrame(frame);
			frame = 0;
		}
		for (const card of cards) {
			for (const property of ["--tilt-x", "--tilt-y", "--par-x", "--par-y"]) {
				card.style.removeProperty(property);
			}
		}
	};

	hero.addEventListener(
		"pointermove",
		(event) => {
			if (event.pointerType !== "mouse") return;
			clientX = event.clientX;
			clientY = event.clientY;
			if (!frame) frame = window.requestAnimationFrame(paint);
		},
		{ passive: true },
	);
	hero.addEventListener("pointerleave", reset);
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
	setupHeroSpotlight();
	setupCollageTilt();
	setupCardTilt();
}

if (document.readyState === "loading") {
	document.addEventListener("DOMContentLoaded", init, { once: true });
} else {
	init();
}
