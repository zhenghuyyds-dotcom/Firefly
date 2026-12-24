import { useEffect, useState } from "react";
import LightRays from "./reactbits/LightRays";

export default function HeroRays() {
	const [reduceMotion, setReduceMotion] = useState(false);
	const [compact, setCompact] = useState(false);

	useEffect(() => {
		const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
		const widthQuery = window.matchMedia("(max-width: 760px)");
		const sync = () => {
			setReduceMotion(motionQuery.matches);
			setCompact(widthQuery.matches);
		};
		sync();
		motionQuery.addEventListener("change", sync);
		widthQuery.addEventListener("change", sync);
		return () => {
			motionQuery.removeEventListener("change", sync);
			widthQuery.removeEventListener("change", sync);
		};
	}, []);

	return (
		<LightRays
			raysOrigin="top-right"
			raysColor="#ffd27a"
			raysSpeed={reduceMotion ? 0 : 0.28}
			lightSpread={0.72}
			rayLength={1.5}
			rayDensity={compact ? 0.45 : 0.7}
			tilt={0.04}
			raySharpness={0.55}
			glow={0.55}
			haze={0.28}
			atmosphere={0.35}
			intensity={0.82}
			saturation={0.92}
			fadeDistance={1.1}
			pulsating={false}
			followMouse={!reduceMotion && !compact}
			mouseInfluence={0.22}
			cursorShadow={false}
			clickPulse={false}
			noiseAmount={0.035}
			distortion={0.08}
			intro={!reduceMotion}
			lightMode
			opacity={0.9}
			maxDevicePixelRatio={1.5}
			className="hero-rays__canvas"
		/>
	);
}
