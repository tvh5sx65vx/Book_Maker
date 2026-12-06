import { type CSSProperties, type PointerEvent, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDown, ArrowLeft, ArrowRight, Check, ChevronDown, Download, FileText, FlipHorizontal,
  ImagePlus, LoaderCircle, LockKeyhole, Plus, RotateCw, ScanLine, ShieldCheck, Trash2, Upload, X,
} from "lucide-react";
import { createPdf } from "./lib/pdf";
import { cropImage, type CropRect } from "./lib/cropImage";
import { reorderPages, revokePageUrls, rotatePage } from "./lib/pages";
import { processImage } from "./lib/imageProcessing";
import type { ScanMode, ScanPage } from "./types";

type Screen = "home" | "capture" | "review" | "export";
const modeNames: Record<ScanMode, string> = {
  original: "Original",
  blackwhite: "Black & White",
  grayscale: "Grayscale",
  color: "Enhanced Color",
};
const makeId = () => crypto.randomUUID();

function CropOverlay({
  crop,
  onChange,
  children,
  label,
  style,
}: {
  crop: CropRect;
  onChange: (crop: CropRect) => void;
  children: ReactNode;
  label: string;
  style?: CSSProperties;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const cornerRef = useRef<string | null>(null);
  const minimum = 0.08;
  const moveCorner = (event: PointerEvent<HTMLDivElement>) => {
    const corner = cornerRef.current;
    const bounds = containerRef.current?.getBoundingClientRect();
    if (!corner || !bounds?.width || !bounds.height) return;
    const x = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
    const y = Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height));
    const next = { ...crop };
    if (corner.includes("left")) next.left = Math.max(0, Math.min(x, 1 - crop.right - minimum));
    if (corner.includes("right")) next.right = Math.max(0, Math.min(1 - x, 1 - crop.left - minimum));
    if (corner.includes("top")) next.top = Math.max(0, Math.min(y, 1 - crop.bottom - minimum));
    if (corner.includes("bottom")) next.bottom = Math.max(0, Math.min(1 - y, 1 - crop.top - minimum));
    onChange(next);
  };
  return (
    <div
      className="crop-editor"
      ref={containerRef}
      style={style}
      onPointerMove={moveCorner}
      onPointerUp={() => { cornerRef.current = null; }}
      onPointerCancel={() => { cornerRef.current = null; }}
      onLostPointerCapture={() => { cornerRef.current = null; }}
    >
      {children}
      <div
        className="crop-selection"
        style={{
          left: `${crop.left * 100}%`,
          top: `${crop.top * 100}%`,
          width: `${(1 - crop.left - crop.right) * 100}%`,
          height: `${(1 - crop.top - crop.bottom) * 100}%`,
        }}
        aria-label={label}
      >
        {(["top-left", "top-right", "bottom-right", "bottom-left"] as const).map((corner) => (
          <button
            type="button"
            className={`crop-handle handle-${corner}`}
            aria-label={`Move ${corner.replace("-", " ")} crop corner`}
            key={corner}
            onPointerDown={(event) => {
              event.preventDefault();
              cornerRef.current = corner;
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
          />
        ))}
      </div>
    </div>
  );
}

export default function App() {
  const [screen, setScreen] = useState<Screen>("home");
  const [pages, setPages] = useState<ScanPage[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState("");
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraBusy, setCameraBusy] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<"environment" | "user">("environment");
  const [cameraAspect, setCameraAspect] = useState(4 / 3);
  const [cameraStage, setCameraStage] = useState({ width: 640, height: 480 });
  const [captureCrop, setCaptureCrop] = useState<CropRect>({ top: 0.06, right: 0.06, bottom: 0.06, left: 0.06 });
  const [pendingCapture, setPendingCapture] = useState<{ blob: Blob; url: string } | null>(null);
  const [captureBusy, setCaptureBusy] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const [pdfUrl, setPdfUrl] = useState("");
  const [pdfName, setPdfName] = useState("folio-scan.pdf");
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const retakeInputRef = useRef<HTMLInputElement>(null);
  const retakeIdRef = useRef<string | null>(null);
  const pagesRef = useRef(pages);
  const pdfUrlRef = useRef(pdfUrl);
  const processingRef = useRef(new Map<string, AbortController>());
  const intensityTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingCaptureRef = useRef(pendingCapture);
  pagesRef.current = pages;
  pdfUrlRef.current = pdfUrl;
  pendingCaptureRef.current = pendingCapture;
  const selected = pages.find((page) => page.id === selectedId) ?? pages[0] ?? null;

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraOn(false);
  }, []);

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    processingRef.current.forEach((controller) => controller.abort());
    processingRef.current.clear();
    pagesRef.current.forEach(revokePageUrls);
    if (pdfUrlRef.current) URL.revokeObjectURL(pdfUrlRef.current);
    if (pendingCaptureRef.current) URL.revokeObjectURL(pendingCaptureRef.current.url);
    if (intensityTimerRef.current) clearTimeout(intensityTimerRef.current);
  }, []);

  useEffect(() => {
    if (videoRef.current && streamRef.current) videoRef.current.srcObject = streamRef.current;
  }, [cameraOn, pendingCapture]);

  useEffect(() => {
    const frame = document.querySelector<HTMLElement>(".camera-frame");
    if (!frame) return;
    const updateSize = (width: number) => {
      const maxHeight = Math.min(window.innerHeight * 0.62, 560);
      const stageWidth = Math.max(1, Math.min(width, maxHeight * cameraAspect));
      setCameraStage({ width: stageWidth, height: stageWidth / cameraAspect });
    };
    const observer = new ResizeObserver(([entry]) => updateSize(entry.contentRect.width));
    observer.observe(frame);
    updateSize(frame.clientWidth);
    return () => observer.disconnect();
  }, [cameraAspect, screen]);

  const setPage = (id: string, update: (page: ScanPage) => ScanPage) => {
    setPages((current) => current.map((page) => page.id === id ? update(page) : page));
  };

  const processPage = async (id: string, mode?: ScanMode) => {
    const page = pagesRef.current.find((item) => item.id === id);
    if (!page) return;
    processingRef.current.get(id)?.abort();
    const controller = new AbortController();
    processingRef.current.set(id, controller);
    const nextMode = mode ?? page.mode;
    setPage(id, (item) => ({ ...item, mode: nextMode, status: "processing", progress: 5, error: undefined }));
    try {
      const source = await fetch(page.original, { signal: controller.signal }).then((response) => {
        if (!response.ok) throw new Error("Could not read the selected image.");
        return response.blob();
      });
      const output = await processImage(source, nextMode, page.crop, page.rotation, page.intensity, (progress) => {
        setPage(id, (item) => ({ ...item, progress }));
      }, controller.signal);
      const processed = URL.createObjectURL(output);
      if (controller.signal.aborted || !pagesRef.current.some((item) => item.id === id)) {
        URL.revokeObjectURL(processed);
        return;
      }
      setPage(id, (item) => {
        if (item.processed) URL.revokeObjectURL(item.processed);
        return { ...item, processed, status: "ready", progress: 100 };
      });
    } catch (error) {
      if (controller.signal.aborted) return;
      setPage(id, (item) => ({
        ...item, status: "error", error: error instanceof Error ? error.message : "Page processing failed.",
      }));
    } finally {
      if (processingRef.current.get(id) === controller) processingRef.current.delete(id);
    }
  };

  const addImageFiles = (files: FileList | File[]) => {
    const images = Array.from(files).filter((file) => file.type.startsWith("image/"));
    if (!images.length) {
      setNotice("Choose one or more image files to add.");
      return;
    }
    if (screen === "home") clearScan();
    const incoming = images.map((file): ScanPage => ({
      id: makeId(), original: URL.createObjectURL(file), mode: "blackwhite", intensity: 55, status: "processing",
      progress: 0, rotation: 0, crop: { top: 0, right: 0, bottom: 0, left: 0 },
    }));
    setPages((current) => [...current, ...incoming]);
    setSelectedId(incoming[0].id);
    setNotice("");
    setScreen("capture");
    incoming.forEach((page) => window.setTimeout(() => void processPage(page.id), 0));
  };

  const startCamera = async (facing: "environment" | "user" = cameraFacing) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera access is not available in this browser. You can still upload images.");
      return;
    }
    setCameraBusy(true);
    setCameraError("");
    try {
      stopCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      setCameraOn(true);
    } catch (error) {
      setCameraError(error instanceof Error && error.name === "NotAllowedError"
        ? "Camera permission was denied. Allow camera access in your browser settings, or upload images instead."
        : "Could not start the camera. Check that it is connected and not being used by another app.");
    } finally {
      setCameraBusy(false);
    }
  };

  const capturePage = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) {
      setCameraError("The camera is still starting. Try again in a moment.");
      return;
    }
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 2600 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const context = canvas.getContext("2d");
    if (!context) {
      setCameraError("This browser could not capture an image.");
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) {
        setCameraError("The page could not be captured. Please try again.");
        return;
      }
      setCaptureCrop({ top: 0.06, right: 0.06, bottom: 0.06, left: 0.06 });
      setPendingCapture({ blob, url: URL.createObjectURL(blob) });
    }, "image/jpeg", 0.94);
  };

  const discardCapture = () => {
    if (pendingCapture) URL.revokeObjectURL(pendingCapture.url);
    setPendingCapture(null);
  };

  const confirmCapture = async () => {
    if (!pendingCapture || captureBusy) return;
    setCaptureBusy(true);
    try {
      const cropped = await cropImage(pendingCapture.blob, captureCrop);
      const page: ScanPage = {
        id: makeId(), original: URL.createObjectURL(cropped), mode: "blackwhite", intensity: 55,
        status: "processing", progress: 0, rotation: 0, crop: { top: 0, right: 0, bottom: 0, left: 0 },
      };
      URL.revokeObjectURL(pendingCapture.url);
      setPendingCapture(null);
      setPages((current) => [...current, page]);
      setSelectedId(page.id);
      window.setTimeout(() => void processPage(page.id), 0);
    } catch (error) {
      setCameraError(error instanceof Error ? error.message : "Could not crop the captured page.");
    } finally {
      setCaptureBusy(false);
    }
  };

  const removePage = (id: string) => {
    processingRef.current.get(id)?.abort();
    processingRef.current.delete(id);
    const page = pagesRef.current.find((item) => item.id === id);
    if (page) revokePageUrls(page);
    const next = pagesRef.current.filter((item) => item.id !== id);
    setPages(next);
    setSelectedId((current) => current === id ? next[0]?.id ?? null : current);
  };

  const retakePage = (id: string) => {
    retakeIdRef.current = id;
    retakeInputRef.current?.click();
  };

  const acceptRetake = (file?: File) => {
    const id = retakeIdRef.current;
    if (!id || !file) return;
    processingRef.current.get(id)?.abort();
    processingRef.current.delete(id);
    const currentPage = pagesRef.current.find((page) => page.id === id);
    if (currentPage) revokePageUrls(currentPage);
    setPage(id, (page) => {
      return { ...page, original: URL.createObjectURL(file), processed: undefined, status: "processing", progress: 0 };
    });
    window.setTimeout(() => void processPage(id), 0);
    retakeIdRef.current = null;
  };

  const exportPdf = async () => {
    if (pages.length === 0 || pages.some((page) => page.status !== "ready")) return;
    setExporting(true);
    try {
      const name = `folio-scan-${new Date().toISOString().slice(0, 10)}.pdf`;
      const blob = await createPdf(pages, name);
      if (pdfUrl) URL.revokeObjectURL(pdfUrl);
      setPdfUrl(URL.createObjectURL(blob));
      setPdfName(name);
      setScreen("export");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not create the PDF.");
    } finally {
      setExporting(false);
    }
  };

  const clearScan = () => {
    if (pendingCapture) URL.revokeObjectURL(pendingCapture.url);
    setPendingCapture(null);
    processingRef.current.forEach((controller) => controller.abort());
    processingRef.current.clear();
    pagesRef.current.forEach(revokePageUrls);
    setPages([]);
    setSelectedId(null);
    if (pdfUrlRef.current) URL.revokeObjectURL(pdfUrlRef.current);
    setPdfUrl("");
    setNotice("");
  };
  const beginNewScan = () => {
    clearScan();
    setCaptureCrop({ top: 0.06, right: 0.06, bottom: 0.06, left: 0.06 });
    setScreen("capture");
    void startCamera();
  };

  const changeMode = (mode: ScanMode) => {
    if (selected) void processPage(selected.id, mode);
  };
  const changeIntensity = (intensity: number) => {
    if (!selected) return;
    setPage(selected.id, (page) => ({ ...page, intensity }));
    if (intensityTimerRef.current) clearTimeout(intensityTimerRef.current);
    intensityTimerRef.current = setTimeout(() => {
      void processPage(selected.id);
      intensityTimerRef.current = null;
    }, 180);
  };
  const changeCrop = (side: keyof ScanPage["crop"], value: number) => {
    if (!selected) return;
    setPage(selected.id, (page) => ({ ...page, crop: { ...page.crop, [side]: value } }));
  };
  const sortedPages = (from: string, to: string) => setPages((current) => reorderPages(current, from, to));

  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="brand" onClick={() => { stopCamera(); setScreen("home"); }} aria-label="Folio home">
          <span className="brand-mark"><ScanLine size={21} /></span><span>folio<span className="brand-dot">.</span></span>
        </button>
        <div className="topbar-right">
          <span className="privacy-note"><LockKeyhole size={14} /> Your scans stay on this device</span>
          {screen !== "home" && <button className="text-button" onClick={() => { stopCamera(); discardCapture(); setScreen("home"); }}>Exit scan</button>}
        </div>
      </header>

      <main>
        {screen === "home" && (
          <section className="home-page">
            <div className="home-heading">
              <span className="eyebrow"><span className="eyebrow-dot" /> YOUR PAPER, MADE DIGITAL</span>
              <h1>Every page,<br /><span>beautifully</span> captured.</h1>
              <p>Turn books, notes, and paperwork into clear, shareable PDFs — right in your browser.</p>
              <div className="home-actions">
                <button className="button button-dark" onClick={beginNewScan}>
                  <ScanLine size={18} /> Start a new scan <ArrowRight size={17} />
                </button>
                <button className="button button-light" onClick={() => fileInputRef.current?.click()}><Upload size={17} /> Upload images</button>
              </div>
              {notice && <p className="notice" role="status">{notice}</p>}
            </div>
            <div className="hero-art" aria-hidden="true">
              <div className="art-glow" />
              <div className="paper paper-back"><span /><span /><span /></div>
              <div className="paper paper-front">
                <div className="paper-brand"><span className="brand-mark small"><ScanLine size={14} /></span> field notes <span>NO. 08</span></div>
                <div className="paper-title">A study in<br />small wonders.</div>
                <div className="paper-rule" />
                <div className="paper-lines"><i /><i /><i /><i /><i /></div>
                <div className="paper-stamp">FIELD<br />NOTES</div>
              </div>
              <div className="art-chip"><Check size={14} /> Scan ready</div>
              <div className="art-counter"><strong>01</strong><span>PAGE</span></div>
            </div>
            <div className="feature-strip">
              <div><span className="feature-icon"><ScanLine size={17} /></span><strong>Scan in sequence</strong><small>Every page, in order</small></div>
              <div><span className="feature-icon"><FlipHorizontal size={17} /></span><strong>Smart enhancement</strong><small>Clean, readable results</small></div>
              <div><span className="feature-icon"><FileText size={17} /></span><strong>PDF, ready to go</strong><small>Review before you export</small></div>
            </div>
          </section>
        )}

        {(screen === "capture" || screen === "review") && (
          <section className="workspace">
            <div className="workspace-heading">
              <div>
                <button className="back-link" onClick={() => { stopCamera(); discardCapture(); setScreen("home"); }}><ArrowLeft size={15} /> All scans</button>
                <h1>{screen === "capture" ? "Capture your pages" : "Review your scan"}</h1>
                <p>{screen === "capture" ? "Add pages one at a time. We’ll keep them in order." : "Fine-tune every page before making your PDF."}</p>
              </div>
              <div className="step-indicator"><span className={screen === "capture" ? "step-active" : "step-done"}>1</span><i /><span className={screen === "review" ? "step-active" : ""}>2</span><i /><span>3</span></div>
            </div>
            <div className="scan-layout">
              <div className="capture-column">
                <div className="camera-frame" style={{ height: cameraStage.height }}>
                  {pendingCapture
                    ? <CropOverlay crop={captureCrop} onChange={setCaptureCrop} label="Captured page crop"
                      style={{ width: cameraStage.width, height: cameraStage.height }}>
                      <img className="camera-image" src={pendingCapture.url} alt="Captured page preview" />
                    </CropOverlay>
                    : cameraOn
                      ? <CropOverlay crop={captureCrop} onChange={setCaptureCrop} label="Live camera crop"
                        style={{ width: cameraStage.width, height: cameraStage.height }}>
                        <video ref={videoRef} autoPlay playsInline muted aria-label="Live camera preview"
                          onLoadedMetadata={(event) => {
                            const { videoWidth, videoHeight } = event.currentTarget;
                            if (videoWidth && videoHeight) setCameraAspect(videoWidth / videoHeight);
                          }} />
                      </CropOverlay>
                      : <div className="camera-placeholder">
                      <div className="camera-placeholder-icon"><ScanLine size={28} /></div>
                      <strong>{pages.length ? "Ready for the next page" : "Set up your camera"}</strong>
                      <span>Place a page in the frame and keep it steady</span>
                      <button className="button button-dark small-button" disabled={cameraBusy} onClick={() => void startCamera()}>
                        {cameraBusy ? <LoaderCircle className="spin" size={16} /> : <ScanLine size={16} />}
                        {cameraBusy ? "Connecting…" : cameraOn ? "Camera on" : "Turn on camera"}
                      </button>
                    </div>}
                  {cameraError && <div className="camera-error" role="alert">{cameraError}</div>}
                  {cameraOn && !pendingCapture && <div className="camera-label"><span className="live-dot" /> LIVE CAMERA</div>}
                  {!pendingCapture && <button className="camera-upload" onClick={() => fileInputRef.current?.click()} title="Upload images" aria-label="Upload images"><ImagePlus size={19} /></button>}
                </div>
                <div className="capture-controls">
                  <span className="capture-count">{pendingCapture ? "Check the crop, then add this page" : pages.length ? `${pages.length} ${pages.length === 1 ? "page" : "pages"} captured` : "No pages yet"}</span>
                  {!pendingCapture && cameraOn && <button className="icon-button flip-button" title="Switch camera" aria-label="Switch camera" onClick={() => {
                    const facing = cameraFacing === "environment" ? "user" : "environment";
                    setCameraFacing(facing);
                    void startCamera(facing);
                  }}><FlipHorizontal size={18} /></button>}
                  {pendingCapture
                    ? <div className="capture-review-actions">
                      <button className="button button-light compact" disabled={captureBusy} onClick={discardCapture}>Retake</button>
                      <button className="button button-dark compact" disabled={captureBusy} onClick={() => void confirmCapture()}>
                        {captureBusy ? <LoaderCircle className="spin" size={15} /> : <Check size={15} />}
                        {captureBusy ? "Saving…" : "Use this page"}
                      </button>
                    </div>
                    : <>
                      <button className="shutter" aria-label="Capture page" disabled={!cameraOn} onClick={capturePage}><span /></button>
                      <button className="icon-button" title="Upload images" aria-label="Upload images" onClick={() => fileInputRef.current?.click()}><ImagePlus size={19} /></button>
                    </>}
                </div>
              </div>
              <aside className="pages-panel">
                <div className="panel-title"><div><strong>Your pages</strong><span>{pages.length ? `${pages.length} in order` : "Pages appear here"}</span></div>
                  {pages.length > 0 && <button className="text-button" onClick={() => fileInputRef.current?.click()}><Plus size={15} /> Add</button>}
                </div>
                {pages.length === 0
                  ? <div className="empty-pages"><div className="empty-stack"><FileText size={22} /></div><strong>Your scan starts here</strong><span>Capture a page or upload<br />images to get started.</span></div>
                  : <div className="thumbnail-list" aria-label="Scanned pages">
                    {pages.map((page, index) => <div key={page.id} className={`page-thumb ${selectedId === page.id ? "thumb-selected" : ""}`}
                      draggable onDragStart={(event) => event.dataTransfer.setData("text/plain", page.id)}
                      onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); sortedPages(event.dataTransfer.getData("text/plain"), page.id); }}
                      onClick={() => setSelectedId(page.id)}>
                      <div className="thumb-image"><img src={page.processed ?? page.original} alt={`Page ${index + 1} thumbnail`} style={{ transform: `rotate(${page.rotation}deg)` }} />
                        {page.status === "processing" && <span className="thumb-progress"><LoaderCircle className="spin" size={15} />{page.progress}%</span>}
                        {page.status === "error" && <span className="thumb-error">Error</span>}
                      </div>
                      <div className="thumb-meta"><strong>{String(index + 1).padStart(2, "0")}</strong><span>{page.status === "processing" ? "Processing" : page.status === "error" ? "Needs retry" : modeNames[page.mode]}</span></div>
                      <button className="thumb-delete" aria-label={`Delete page ${index + 1}`} onClick={(event) => { event.stopPropagation(); removePage(page.id); }}><X size={14} /></button>
                    </div>)}
                    <button className="add-page-card" onClick={() => fileInputRef.current?.click()}><Plus size={17} /><span>Add more pages</span></button>
                  </div>}
                <div className="order-tip"><ArrowDown size={13} /> Drag pages to change their order</div>
                <div className="panel-bottom">
                  {screen === "capture"
                    ? <button className="button button-dark full-button" disabled={pages.length === 0} onClick={() => { stopCamera(); setSelectedId(pages[0]?.id ?? null); setScreen("review"); }}>
                      Review pages <ArrowRight size={16} />
                    </button>
                    : <button className="button button-dark full-button" disabled={pages.length === 0 || pages.some((page) => page.status !== "ready") || exporting} onClick={() => void exportPdf()}>
                      {exporting ? <LoaderCircle className="spin" size={17} /> : <FileText size={17} />}
                      {exporting ? "Creating PDF…" : "Approve & create PDF"} <ArrowRight size={16} />
                    </button>}
                  {pages.some((page) => page.status === "processing") && <span className="processing-note"><LoaderCircle className="spin" size={13} /> Processing pages in the background</span>}
                </div>
              </aside>
            </div>
            {screen === "review" && selected && <div className="review-editor">
              <div className="editor-preview">
                <div className="preview-toolbar"><strong>Page {String(pages.findIndex((page) => page.id === selected.id) + 1).padStart(2, "0")}</strong>
                <div className="preview-actions"><span>{selected.status === "processing" ? "Enhancing…" : selected.status === "error" ? "Processing failed" : `${modeNames[selected.mode]} · ${selected.rotation}°`}</span>
                  <button className={showOriginal ? "preview-toggle selected" : "preview-toggle"} onClick={() => setShowOriginal(true)}>Original</button>
                  <button className={!showOriginal ? "preview-toggle selected" : "preview-toggle"} disabled={!selected.processed} onClick={() => setShowOriginal(false)}>Enhanced</button></div></div>
                <div className="large-preview"><img src={showOriginal ? selected.original : selected.processed ?? selected.original} alt={`Preview page ${pages.findIndex((page) => page.id === selected.id) + 1}`} style={{ transform: `rotate(${selected.rotation}deg)` }} />
                  {selected.status === "processing" && <div className="preview-overlay"><LoaderCircle className="spin" size={24} />Enhancing page · {selected.progress}%</div>}
                </div>
                {selected.error && <div className="processing-error" role="alert">{selected.error}<button className="text-button" onClick={() => void processPage(selected.id)}>Try again</button></div>}
              </div>
              <div className="edit-controls">
                <div className="edit-heading"><div><span className="eyebrow">PAGE CONTROLS</span><h2>Make it just right.</h2></div>
                  <button className="button button-light compact" onClick={() => { setPage(selected.id, (page) => rotatePage(page, 90)); window.setTimeout(() => void processPage(selected.id), 0); }}><RotateCw size={15} /> Rotate</button>
                </div>
                <label className="control-label" htmlFor="mode-select">Enhancement</label>
                <div className="select-wrap"><select id="mode-select" value={selected.mode} onChange={(event) => changeMode(event.target.value as ScanMode)}>
                  {Object.entries(modeNames).map(([value, name]) => <option value={value} key={value}>{name}</option>)}
                </select><ChevronDown size={15} /></div>
                <p className="control-hint">{selected.mode === "blackwhite" ? "Adaptive contrast brings out text while retaining fine detail." : selected.mode === "color" ? "Balances color and contrast for photos and illustrations." : selected.mode === "grayscale" ? "Soft tonal range keeps diagrams and handwriting clear." : "Keep the original image with no enhancement."}</p>
                {selected.mode === "blackwhite" && <>
                  <div className="intensity-heading"><label className="control-label" htmlFor="intensity-slider">Black & white intensity</label><span>{selected.intensity}%</span></div>
                  <input id="intensity-slider" className="intensity-slider" aria-label="Black and white intensity" type="range"
                    min="0" max="100" step="1" value={selected.intensity}
                    onChange={(event) => changeIntensity(Number(event.target.value))} />
                  <p className="control-hint intensity-hint">Lower values keep more natural gray detail. Higher values make text darker and paper cleaner.</p>
                </>}
                <div className="crop-heading"><span className="control-label">Fine-tune crop</span><button className="text-button reset-crop" onClick={() => { setPage(selected.id, (page) => ({ ...page, crop: { top: 0, right: 0, bottom: 0, left: 0 } })); window.setTimeout(() => void processPage(selected.id), 0); }}>Reset</button></div>
                <p className="control-hint crop-hint">Trim extra edges. Drag each slider inward to crop that side.</p>
                {(["top", "right", "bottom", "left"] as const).map((side) => <label className="crop-slider" key={side}><span>{side}</span>
                  <input aria-label={`Crop ${side}`} type="range" min="0" max="0.12" step="0.005" value={selected.crop[side]} onChange={(event) => changeCrop(side, Number(event.target.value))} />
                  <span>{Math.round(selected.crop[side] * 100)}%</span></label>)}
                <button className="button button-light full-button reprocess-button" onClick={() => void processPage(selected.id)}><RotateCw size={15} /> Apply crop & reprocess</button>
                <div className="edit-actions"><button className="text-button danger-text" onClick={() => removePage(selected.id)}><Trash2 size={15} /> Delete page</button>
                  <button className="text-button" onClick={() => retakePage(selected.id)}><ImagePlus size={15} /> Replace image</button></div>
              </div>
            </div>}
          </section>
        )}

        {screen === "export" && (
          <section className="export-page">
            <button className="back-link" onClick={() => setScreen("review")}><ArrowLeft size={15} /> Back to review</button>
            <div className="export-heading"><span className="success-mark"><Check size={19} /></span><span className="eyebrow">READY TO DOWNLOAD</span>
              <h1>Your scan is<br /><span>all together.</span></h1>
              <p>{pages.length} {pages.length === 1 ? "page" : "pages"} are in your PDF, in the order you set.</p>
              <a className="button button-dark download-button" href={pdfUrl} download={pdfName}><Download size={17} /> Download PDF <ArrowRight size={16} /></a>
              <button className="text-button new-scan-link" onClick={() => { clearScan(); setScreen("home"); }}>Start a new scan <ArrowRight size={14} /></button>
            </div>
            <div className="pdf-preview">
              <div className="pdf-preview-top"><div><span className="pdf-file-icon"><FileText size={16} /></span><div><strong>{pdfName}</strong><span>PDF · {pages.length} pages</span></div></div><ShieldCheck size={18} /></div>
              <iframe title="PDF preview" src={pdfUrl} />
              <div className="pdf-page-strip">{pages.map((page, index) => <div key={page.id}><img src={page.processed ?? page.original} alt={`PDF page ${index + 1}`} /><span>{String(index + 1).padStart(2, "0")}</span></div>)}</div>
            </div>
          </section>
        )}
      </main>
      <footer><span>folio<span className="brand-dot">.</span></span><span>Made for the pages worth keeping.</span><span><LockKeyhole size={12} /> Private by design</span></footer>
      <input ref={fileInputRef} className="visually-hidden" type="file" accept="image/*" multiple onChange={(event) => { if (event.target.files) addImageFiles(event.target.files); event.currentTarget.value = ""; }} />
      <input ref={retakeInputRef} className="visually-hidden" type="file" accept="image/*" onChange={(event) => { acceptRetake(event.target.files?.[0]); event.currentTarget.value = ""; }} />
    </div>
  );
}
