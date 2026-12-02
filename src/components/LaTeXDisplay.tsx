import { useEffect, useState } from 'react';
import { BlockMath } from 'react-katex';



export default function LaTeXDisplay({ content }: { content: string }) {
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        setCopied(false);
    }, [content]);

    const copyToClipboard = async(): Promise<void> => {
        if (!content) return;
        try {
            if (!navigator.clipboard) {
            throw new Error("Clipboard API is not available in this browser context.");
            }
            await navigator.clipboard.writeText(content);
            setCopied(true);
        } catch (error) {
            console.error("Failed to copy text: ", error);
        }
    };

    const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            void copyToClipboard();
        }
    };

    return (
        <div className="mt-4 mb-4 flex flex-col justify-center items-center min-h-[70px]">
            {content && (
                <div
                    className="latex-wrapper clickable"
                    role="button"
                    tabIndex={0}
                    aria-label={copied ? "Copied LaTeX to clipboard" : "Copy identified LaTeX"}
                    onClick={() => void copyToClipboard()}
                    onKeyDown={handleKeyDown}
                >
                    <BlockMath math={content} />
                    <span className="latex-tooltip" aria-live="polite">
                        {copied ? "Copied!" : "Click to copy LaTeX"}
                    </span>
                </div>
            )}
        </div>
    )
}