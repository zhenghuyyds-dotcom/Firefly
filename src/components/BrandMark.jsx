import { useCallback, useEffect, useRef, useState } from "react";
import ElectricLogo from "./ElectricLogo.jsx";
import "./ElectricLogo.css";

const REDUCE_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/**
 * The site's brand stamp. The glyph is always present as a static fallback;
 * ElectricLogo mounts over it only when motion is allowed and WebGL paints.
 */
export default function BrandMark({ glyph, surface = "header" }) {
	const [motionAllowed, setMotionAllowed] = useState(false);
	const [painted, setPainted] = useState(false);
	const paintedRef = useRef(false);

	useEffect(() => {
		const media = window.matchMedia?.(REDUCE_MOTION_QUERY);
		if (!media) {
			setMotionAllowed(true);
			return undefined;
		}
		const sync = () => {
			const allowed = !media.matches;
			setMotionAllowed(allowed);
			if (!allowed) {
				paintedRef.current = false;
				setPainted(false);
			}
		};
		sync();
		media.addEventListener?.("change", sync);
		return () => media.removeEventListener?.("change", sync);
	}, []);

	const handleRender = useCallback(() => {
		if (paintedRef.current) return;
		paintedRef.current = true;
		setPainted(true);
	}, []);

	const handleUnavailable = useCallback(() => {
		paintedRef.current = false;
		setPainted(false);
	}, []);

	const isFooter = surface === "footer";
	const src = glyph === "H" ? "/electric-mark-en.svg" : "/electric-mark-zh.svg";

	return (
		<span
			className={`electric-brand-mark electric-brand-mark--${surface}${painted ? " is-painted" : ""}`}
			aria-hidden="true"
		>
			<span className="electric-brand-mark__glyph">{glyph}</span>
			{motionAllowed ? (
				<ElectricLogo
					className="electric-brand-mark__canvas"
					src={src}
					color={isFooter ? "#111111" : "#f7ffd9"}
					glowColor={isFooter ? "#111111" : "#dfff2e"}
					scale={isFooter ? 0.7 : 0.68}
					intensity={isFooter ? 1.02 : 1.12}
					glow={isFooter ? 0.5 : 1.15}
					thickness={isFooter ? 1.35 : 1.4}
					strands={4}
					bend={isFooter ? 0.42 : 0.48}
					crackle={isFooter ? 1.05 : 1.18}
					arcs={1}
					flicker={isFooter ? 0.45 : 0.55}
					fill={isFooter ? 0.16 : 0.14}
					speed={2.2}
					interactive
					cursorIntensity={0.9}
					cursorRadius={46}
					theme={isFooter ? "light" : "dark"}
					onRender={handleRender}
					onUnavailable={handleUnavailable}
				/>
			) : null}
		</span>
	);
}
