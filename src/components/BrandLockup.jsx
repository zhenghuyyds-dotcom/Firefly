import { useCallback, useEffect, useRef, useState } from "react";
import ElectricLogo from "./ElectricLogo.jsx";
import "./ElectricLogo.css";
import "./BrandLockup.css";

const REDUCE_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/**
 * Full Happy Diary lockup (stamp + wordmark + tagline) rendered as one
 * ElectricLogo shape. The normal brand lockup stays underneath as the
 * server-rendered, reduced-motion and no-WebGL fallback.
 */
export default function BrandLockup({ locale = "zh", siteName = "快乐日记", tagline = "每个人的日记本" }) {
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

	const isEnglish = locale === "en";
	const src = isEnglish ? "/logo-en.svg" : "/logo.svg";
	const stamp = isEnglish ? "H" : "日";

	return (
		<span
			className={`electric-lockup electric-lockup--header${painted ? " is-painted" : ""}`}
			data-locale={locale}
		>
			<span className="electric-lockup__static" aria-hidden="true">
				<span className="electric-lockup__stamp">{stamp}</span>
				<span className="electric-lockup__name">
					{siteName}
					<small>{tagline}</small>
				</span>
			</span>
			{motionAllowed ? (
				<ElectricLogo
					className="electric-lockup__canvas"
					src={src}
					color="#ecc7ff"
					glowColor="#c4ea08"
					scale={0.93}
					strands={3}
					bend={0}
					crackle={2}
					arcs={0}
					speed={2.85}
					interactive
					intensity={1.35}
					glow={0.5}
					thickness={0.5}
					flicker={0}
					fill={1}
					cursorIntensity={2}
					cursorRadius={260}
					onRender={handleRender}
					onUnavailable={handleUnavailable}
				/>
			) : null}
		</span>
	);
}
