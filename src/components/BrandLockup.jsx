import { useCallback, useEffect, useRef, useState } from "react";
import ElectricLogo from "./ElectricLogo.jsx";
import "./ElectricLogo.css";
import "./BrandLockup.css";

const REDUCE_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/**
 * Header wordmark rendered as one ElectricLogo shape on an ink badge: 快乐日记
 * for the Chinese site, Happy Diary for the English site. The plain wordmark
 * underneath is the server-rendered, reduced-motion and no-WebGL fallback.
 */
export default function BrandLockup({ locale = "zh" }) {
	const isEnglish = locale === "en";
	const wordmarkSrc = isEnglish ? "/logo-en.svg" : "/logo.svg";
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

	return (
		<span
			className={`electric-lockup electric-lockup--header${isEnglish ? " electric-lockup--en" : ""}${painted ? " is-painted" : ""}`}
		>
			<span
				className={`electric-lockup__static${isEnglish ? " electric-lockup__static--en" : ""}`}
				aria-hidden="true"
			>
				{isEnglish ? null : "快乐日记"}
			</span>
			{motionAllowed ? (
				<span className="electric-lockup__stage" aria-hidden="true">
					<ElectricLogo
						key={wordmarkSrc}
						className="electric-lockup__canvas"
						src={wordmarkSrc}
						color="#ecc7ff"
						glowColor="#c4ea08"
						scale={0.2}
						strands={3}
						bend={0}
						crackle={2}
						arcs={0}
						speed={0}
						interactive
						intensity={0.85}
						glow={0.5}
						thickness={0.5}
						flicker={0}
						fill={1}
						cursorIntensity={0}
						cursorRadius={300}
						onRender={handleRender}
						onUnavailable={handleUnavailable}
					/>
				</span>
			) : null}
		</span>
	);
}
