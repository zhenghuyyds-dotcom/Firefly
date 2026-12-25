import AcidSquares from './AcidSquares';

/**
 * AcidSquares field used behind the homepage's dark "about" strip.
 * The layer is decorative and pointer-transparent so the copy and links above
 * it stay selectable; the shader still receives window pointer events.
 */
export default function AcidSquaresBackdrop() {
	return (
		<div className="about-strip__acid" aria-hidden="true" data-acid-squares>
			<AcidSquares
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
