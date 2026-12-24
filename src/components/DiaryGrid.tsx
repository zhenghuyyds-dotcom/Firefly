import type { CSSProperties } from "react";
import SpotlightCard from "./reactbits/SpotlightCard";

export type DiaryGridItem = {
	id: string;
	href: string;
	title: string;
	excerpt: string;
	dateShort: string;
	dateNumeric: string;
	wordCount: number;
	wordLabel: string;
	paperColor: string;
	dark: boolean;
	dots?: string[];
	noContent: string;
	readLabel: string;
};

const FALLBACK_DOTS = ["#f7f3e8", "#f4bd92", "#f5d67b", "#b8d9d2", "#eeb5be"];

function dotsFor(entry: DiaryGridItem) {
	const dots = (entry.dots ?? []).filter(Boolean).slice(0, 4);
	return dots.length >= 3 ? [...dots, entry.paperColor] : [...FALLBACK_DOTS.slice(0, 4), entry.paperColor];
}

export default function DiaryGrid({ entries }: { entries: DiaryGridItem[] }) {
	return (
		<div className="diary-grid">
			{entries.map((entry, index) => {
				const ink = entry.dark ? "#fff9ec" : "#142820";
				const muted = entry.dark ? "rgba(255,249,236,.7)" : "rgba(20,40,32,.68)";
				const rule = entry.dark ? "rgba(255,249,236,.2)" : "rgba(20,40,32,.16)";
				const style = {
					"--diary-paper": entry.paperColor,
					"--diary-ink": ink,
					"--diary-muted": muted,
					"--diary-rule": rule,
					"--spotlight-card-surface": entry.paperColor,
					"--spotlight-card-border": "transparent",
					"--spotlight-card-shadow": "none",
				} as CSSProperties;

				return (
					<SpotlightCard
						key={entry.id}
						className={`diary-card${entry.dark ? " diary-card--dark" : ""}`}
						theme="light"
						spotlightColor={entry.dark ? "#ffe8b8" : "#e2a34c"}
						intensity={entry.dark ? 0.42 : 0.3}
						spotlightSize={340}
						softness={0.78}
						borderGlow={0.42}
						proximity={110}
						smoothing={0.32}
						grain={0.1}
						style={style}
					>
						<a className="diary-card__link" href={entry.href} aria-label={entry.readLabel}>
							<span className="diary-card__top">
								<span className="diary-card__no">PAGE {String(index + 1).padStart(2, "0")}</span>
								<span className="diary-card__date">{entry.dateShort}</span>
							</span>
							<h3 className="diary-card__title">{entry.title}</h3>
							<p className="diary-card__excerpt">{entry.excerpt || entry.noContent}</p>
							<span className="diary-card__foot">
								<span className="diary-card__palette" aria-hidden="true">
									{dotsFor(entry).map((dot, dotIndex) => (
										<i key={dotIndex} style={{ backgroundColor: dot }} />
									))}
									<small>
										{entry.wordCount} {entry.wordLabel}
									</small>
								</span>
								<span className="diary-card__more">
									<small>{entry.dateNumeric}</small>
									<i aria-hidden="true">→</i>
								</span>
							</span>
						</a>
					</SpotlightCard>
				);
			})}
		</div>
	);
}
