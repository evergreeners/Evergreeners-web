/** The Evergreeners seal: pixel iconography instead of a generic star. */
export function EvergreenSeal({ size = 64, color }: { size?: number; color: string }) {
    const cells = [
        [0, 1, 1, 1, 0],
        [1, 1, 0, 1, 1],
        [1, 0, 1, 0, 1],
        [1, 1, 1, 1, 1],
        [0, 1, 0, 1, 0],
    ];
    return (
        <svg width={size} height={size} viewBox="0 0 50 50" aria-hidden>
            <rect x="1" y="1" width="48" height="48" rx="10" fill="none" stroke={color} strokeOpacity="0.35" />
            {cells.map((row, rowIndex) =>
                row.map((filled, colIndex) =>
                    filled ? (
                        <rect
                            key={`${rowIndex}-${colIndex}`}
                            x={9 + colIndex * 7}
                            y={9 + rowIndex * 7}
                            width={5.6}
                            height={5.6}
                            rx={1}
                            fill={color}
                            opacity={0.55 + ((rowIndex + colIndex) % 3) * 0.15}
                        />
                    ) : null,
                ),
            )}
        </svg>
    );
}
