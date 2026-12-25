import { useEffect, useState } from "react";
import AcidSquares from "./AcidSquares";

/**
 * Site-wide AcidSquares field mounted once in BaseLayout.
 *
 * It lives in a fixed, pointer-transparent layer behind every page, including
 * the homepage's about strip, so every section shares the same tile scale and
 * palette. The paper surfaces above it keep text readable in both themes.
 */
export default function SiteAcidBackdrop() {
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

	return (
		<div className="site-acid" aria-hidden="true" data-site-acid>
			<AcidSquares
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
