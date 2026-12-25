import { useEffect, useState } from "react";
import AcidSquares from "./AcidSquares";

/**
 * Site-wide AcidSquares field mounted once in BaseLayout.
 *
 * It lives in a fixed, pointer-transparent layer behind every page. On the
 * homepage the dark "about" strip paints its own opaque canvas over this one;
 * we pause the global field while that strip covers the viewport so only one
 * WebGL scene is animating at a time.
 */
export default function SiteAcidBackdrop() {
	const [paused, setPaused] = useState(false);
	const [lightTheme, setLightTheme] = useState(() =>
		typeof document === "undefined"
			? true
			: document.documentElement.dataset.theme !== "dark",
	);

	useEffect(() => {
		const root = document.documentElement;
		const syncTheme = () => setLightTheme(root.dataset.theme !== "dark");
		syncTheme();
		const themeObserver = new MutationObserver(syncTheme);
		themeObserver.observe(root, {
			attributes: true,
			attributeFilter: ["data-theme"],
		});
		return () => themeObserver.disconnect();
	}, []);

	useEffect(() => {
		const strip = document.querySelector(".about-strip");
		if (!strip || typeof IntersectionObserver === "undefined") return;

		const observer = new IntersectionObserver(
			(entries) => {
				const entry = entries[entries.length - 1];
				if (!entry) return;
				const rect = entry.boundingClientRect;
				const viewport = entry.rootBounds?.height ?? window.innerHeight;
				const coversViewport =
					entry.isIntersecting &&
					rect.top <= 48 &&
					rect.bottom >= viewport - 48;
				setPaused(coversViewport);
			},
			{ threshold: [0, 0.25, 0.5, 0.75, 1] },
		);

		observer.observe(strip);
		return () => observer.disconnect();
	}, []);

	return (
		<div className="site-acid" aria-hidden="true" data-site-acid>
			<AcidSquares
				paused={paused}
				lightMode={lightTheme}
				color="#c4ea08"
				accentColor="#c4ea08"
				secondaryColor="#c4ea08"
				tileSize={1.05}
				gap={0}
				roundness={0}
				rotation={0}
				waves={0.5}
				pulse={2}
				lighting="backlit"
				tilt={0}
				grain={0}
				intro
				mouseInteraction
				bulge={0.5}
				gloss={1}
				waveScale={2.5}
				speed={2}
				shape="round"
				pulseSpeed={0.2}
				pulseSpacing={3}
				pulseWidth={3}
				brightness={1.5}
				zoom={0.5}
				depth={20}
				mouseStrength={2}
				mouseRadius={1}
				detail="high"
			/>
		</div>
	);
}
