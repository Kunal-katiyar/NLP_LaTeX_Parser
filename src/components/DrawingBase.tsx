import DrawingCanvas from "./DrawingCanvas"
// import LaTeXDisplay from "./LaTeXDisplay.tsx"
import { motion, useDragControls } from "framer-motion"
import { Trash, Undo, Redo, Eraser, Pen, Shrink } from 'lucide-react';
import dragIcon from "@/assets/drag-icon.png"
import minimizeIcon from "@/assets/minimize-icon.png"
import inkPenUrl from "@/assets/ink-pen.svg?url"
import eraserUrl from "@/assets/eraser-icon-32.png?url"
import { useState, useEffect, useRef } from "react"
import { storage } from "wxt/utils/storage"
import { canvasBasePositionKey, popupStorageKey } from "@@/global.vars"
import type { Coords } from "@@/formatting/types"
import { arrangeInCircle, resetInnerPositions } from "@/helpers/helper.functions";
import type { CanvasPath, ReactSketchCanvasRef } from "react-sketch-canvas";
import LaTeXDisplay from "./LaTeXDisplay";

const defaultCoords: Coords = {
    x: 0,
    y: 0
}

const defaultSize = {
    width: 320,
    height: 320,
}

const demoLatexStages = [
    "",
    "\\sum",
    "\\sum^{n}",
    "\\sum_{i}^{n}",
    "\\sum_{i=}^{n}",
    "\\sum_{i=1}^{n}",
    "\\sum_{i=1}^{n} x",
    "\\sum_{i=1}^{n} x_i",
];

function getDemoStageForStrokeCount(strokeCount: number): number {
    if (strokeCount >= 11) return 7;
    if (strokeCount >= 9) return 6;
    if (strokeCount >= 7) return 5;
    if (strokeCount >= 6) return 4;
    if (strokeCount >= 4) return 3;
    if (strokeCount >= 2) return 2;
    return strokeCount === 1 ? 1 : 0;
}

export default function DrawingBase({ popupStatus }: Readonly<{ popupStatus: boolean }>) {
    const dragControls = useDragControls()
    const [toggledCanvas, setToggledCanvas] = useState<boolean>(true);
    const [coords, setCoords] = useState<Coords>(defaultCoords);
    const [size, setSize] = useState(defaultSize);
    const [canvasRef, setCanvasRef] = useState<ReactSketchCanvasRef | null>(null);
    const [latex, setLatex] = useState("");
    const demoStage = useRef(0);
    const completedStrokeCount = useRef(0);
    const pendingHistoryStrokeCount = useRef<number | null>(null);
    const pendingLatex = useRef<string[]>([]);
    const resultTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    const queueLatexResult = (result: string) => {
        pendingLatex.current.push(result);
        if (resultTimer.current !== null) return;

        const showNextResult = () => {
            resultTimer.current = setTimeout(() => {
                resultTimer.current = null;
                const nextResult = pendingLatex.current.shift();
                if (nextResult !== undefined) setLatex(nextResult);
                if (pendingLatex.current.length > 0) showNextResult();
            }, 1200);
        };

        showNextResult();
    };

    const updateDemoStage = (strokeCount: number) => {
        const nextStage = getDemoStageForStrokeCount(strokeCount);
        if (nextStage === demoStage.current) return;

        if (nextStage < demoStage.current) {
            if (resultTimer.current !== null) clearTimeout(resultTimer.current);
            resultTimer.current = null;
            pendingLatex.current = [];
            queueLatexResult(demoLatexStages[nextStage] ?? "");
        } else {
            for (let stage = demoStage.current + 1; stage <= nextStage; stage += 1) {
                const result = demoLatexStages[stage];
                if (result !== undefined) queueLatexResult(result);
            }
        }

        demoStage.current = nextStage;
    };

    const handleCompletedStroke = (_path: CanvasPath, _isEraser: boolean) => {
        completedStrokeCount.current += 1;
        updateDemoStage(completedStrokeCount.current);
    };

    const handleCanvasChange = (paths: CanvasPath[]) => {
        if (pendingHistoryStrokeCount.current !== paths.length) return;

        pendingHistoryStrokeCount.current = null;
        completedStrokeCount.current = paths.length;
        updateDemoStage(paths.length);
    };

    const handleUndo = () => {
        pendingHistoryStrokeCount.current = Math.max(0, completedStrokeCount.current - 1);
        canvasRef?.undo();
    };

    const handleRedo = () => {
        pendingHistoryStrokeCount.current = completedStrokeCount.current + 1;
        canvasRef?.redo();
    };

    const handleClearCanvas = () => {
        pendingHistoryStrokeCount.current = null;
        canvasRef?.resetCanvas();
        completedStrokeCount.current = 0;
        if (resultTimer.current !== null) clearTimeout(resultTimer.current);
        resultTimer.current = null;
        pendingLatex.current = [];
        demoStage.current = 0;
        queueLatexResult("");
    };

    const setCanvasCursor = (cursor: string) => {
        const canvas = document.getElementById("latex-parser-root")?.shadowRoot?.getElementById("canvas-outer");
        if (!canvas) return;

        canvas.style.cursor = cursor;
        canvas.querySelectorAll("*").forEach((element) => {
            if (element instanceof HTMLElement || element instanceof SVGElement) {
                element.style.cursor = cursor;
            }
        });
    };

    const enablePenCursor = () => {
        const canvas = document.getElementById("latex-parser-root")?.shadowRoot?.getElementById("canvas-outer");
        if (!canvas) return;
        const cc = canvas.classList;
        if (cc.contains("erasing")) cc.remove("erasing")
        if (!cc.contains("writing")) cc.add("writing")
        setCanvasCursor(`url("${inkPenUrl}") 10 20, auto`);
    }

    const enableEraserCursor = () => {
        const canvas = document.getElementById("latex-parser-root")?.shadowRoot?.getElementById("canvas-outer");
        if (!canvas) return;
        const cc = canvas.classList;
        if (cc.contains("writing")) cc.remove("writing")
        if (!cc.contains("erasing")) cc.add("erasing")
        setCanvasCursor(`url("${eraserUrl}") 10 20, auto`);
    }

    useEffect(() => {
        void storage.getItem<Coords>(canvasBasePositionKey).then((savedCoords) => {
            if (savedCoords && Number.isFinite(savedCoords.x) && Number.isFinite(savedCoords.y)) setCoords(savedCoords)
        })
        
        const unwatch = storage.watch<Coords>(canvasBasePositionKey, (newCoords) => {
            if (newCoords && Number.isFinite(newCoords.x) && Number.isFinite(newCoords.y)) setCoords(newCoords)
        })

        return () => unwatch();
    }, [])

    useEffect(() => {
        if (popupStatus && toggledCanvas) enablePenCursor();
    }, [popupStatus, toggledCanvas]);

    const handleShrinkCanvas = async () => {
        await storage.setItem(popupStorageKey, false);
        setToggledCanvas(false);
    }

    useEffect(() => {
        if (popupStatus) setToggledCanvas(true);
        else setToggledCanvas(false);
    }, [popupStatus])

    useEffect(() => () => {
        if (resultTimer.current !== null) clearTimeout(resultTimer.current);
    }, []);

    const startResize = (event: React.PointerEvent<HTMLDivElement>) => {
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.setPointerCapture(event.pointerId);

        const startX = event.clientX;
        const startY = event.clientY;
        const startWidth = size.width;
        const startHeight = size.height;

        const handlePointerMove = (moveEvent: PointerEvent) => {
            setSize({
                width: Math.max(240, startWidth + moveEvent.clientX - startX),
                height: Math.max(240, startHeight + moveEvent.clientY - startY),
            });
        };

        const handlePointerUp = () => {
            window.removeEventListener("pointermove", handlePointerMove);
            window.removeEventListener("pointerup", handlePointerUp);
        };

        window.addEventListener("pointermove", handlePointerMove);
        window.addEventListener("pointerup", handlePointerUp);
    };

    return (
        <div className="popup-container">
            {popupStatus && toggledCanvas && (
                <motion.div drag dragListener={false} style={{x: coords.x, y: coords.y, width: size.width, height: size.height}} 
                onDragEnd={(e, info) => {
                    const updatedCoords = {
                        x: coords.x + info.offset.x,
                        y: coords.y + info.offset.y
                    }

                    setCoords(updatedCoords);
                    void storage.setItem(canvasBasePositionKey, updatedCoords)
                }}
                dragControls={dragControls} className="drawing-panel hide-scrollbar" dragMomentum={false}>
                    <div className="main-button -translate-x-1/2 -translate-y-1/2" id="main-btn" onMouseEnter={() => arrangeInCircle()} onMouseLeave={() => resetInnerPositions()}>
                        <img src={dragIcon} id="drag-icon" alt="Drag Canvas" draggable={false} 
                        onPointerDown={(event) => { dragControls.start(event); } } className="icon grabbable drag-icon"/>
                        <div className="inner-buttons">
                            <button className="inner-btn" id="redo-action-btn" onClick={handleRedo}><Redo /></button>
                            <button className="inner-btn" id="clear-canvas-btn" onClick={handleClearCanvas}><Trash /></button>
                            <button className="inner-btn" id="shrink-canvas-btn" onClick={async () => handleShrinkCanvas()}><Shrink /></button>
                            <button className="inner-btn" id="undo-action-btn" onClick={handleUndo}><Undo /></button>
                            <button className="inner-btn" id="pen-mode-btn" onClick={() => { canvasRef?.eraseMode(false); enablePenCursor(); }}><Pen /></button>
                            <button className="inner-btn" id="eraser-mode-btn" onClick={() => { canvasRef?.eraseMode(true); enableEraserCursor(); }}><Eraser /></button>
                        </div>
                    </div>
                    <div className="canvas-scroll-area">
                        <DrawingCanvas
                            setCanvasRef={setCanvasRef}
                            onChange={handleCanvasChange}
                            onStroke={handleCompletedStroke}
                        />
                    </div>
                    <div className="resize-handle" onPointerDown={startResize} />
                    <LaTeXDisplay content={latex}/>

                </motion.div>
                
            )
            }
        </div>
    )
}