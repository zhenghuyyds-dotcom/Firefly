import SplitText from "./reactbits/SplitText/SplitText";

type Props = {
	locale?: "zh" | "en";
};

export default function HeroHeadline({ locale = "zh" }: Props) {
	const line1 = locale === "en" ? "Write today," : "把今天，";
	const line2 = locale === "en" ? "let it glow." : "写成会发光的纸。";

	return (
		<span className="hero-headline">
			<span className="hero-headline__line hero-headline__line--one">
				<SplitText
					text={line1}
					tag="span"
					className="hero-headline__split"
					splitType="chars"
					delay={38}
					duration={0.85}
					ease="power3.out"
					from={{ opacity: 0, y: 34, filter: "blur(7px)" }}
					to={{ opacity: 1, y: 0, filter: "blur(0px)" }}
					effect="blur"
					trigger="load"
					textAlign="left"
					hoverEffect="none"
				/>
			</span>
			<span className="hero-headline__line hero-headline__line--two">
				<SplitText
					text={line2}
					tag="span"
					className="hero-headline__split hero-headline__split--accent"
					splitType="chars"
					delay={34}
					duration={0.9}
					ease="power3.out"
					from={{ opacity: 0, y: 30, filter: "blur(8px)" }}
					to={{ opacity: 1, y: 0, filter: "blur(0px)" }}
					effect="blur"
					trigger="load"
					textAlign="left"
					hoverEffect="none"
				/>
			</span>
		</span>
	);
}
