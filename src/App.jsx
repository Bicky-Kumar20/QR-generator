import { useState, useRef, useEffect } from "react";
import { QRCodeCanvas } from "qrcode.react";
import "./App.css";

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB

const ALLOWED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
];

function getShareableBaseUrl(config) {
  if (!config?.localIp || !config?.port) {
    return window.location.origin;
  }

  const { hostname } = window.location;

  if (hostname === "localhost" || hostname === "127.0.0.1") {
    return `http://${config.localIp}:${config.port}`;
  }

  return window.location.origin;
}

function App() {
  const [mode, setMode] = useState("text");
  const [text, setText] = useState("");
  const [qrValue, setQrValue] = useState("");
  const [fileUrl, setFileUrl] = useState("");
  const [file, setFile] = useState(null);
  const [filePreview, setFilePreview] = useState(null);
  const [error, setError] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [serverConfig, setServerConfig] = useState(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    fetch("/api/config")
      .then((res) => res.json())
      .then((data) => setServerConfig(data))
      .catch(() => setServerConfig(null));
  }, []);

  const resetOutput = () => {
    setQrValue("");
    setFileUrl("");
    setError("");
  };

  const generateQR = async () => {
    resetOutput();

    if (mode === "text") {
      if (!text.trim()) {
        setError("Please enter a URL or text.");
        return;
      }
      setQrValue(text.trim());
      return;
    }

    if (!file) {
      setError("Please upload an image or document.");
      return;
    }

    if (file.size > MAX_FILE_SIZE) {
      setError("File is too large. Maximum size is 5 MB.");
      return;
    }

    setIsUploading(true);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Upload failed. Please try again.");
      }

      const shareUrl = data.fullUrl || `${getShareableBaseUrl(serverConfig)}${data.viewPath}`;
      setQrValue(shareUrl);
      setFileUrl(shareUrl);
    } catch (err) {
      setError(err.message);
    } finally {
      setIsUploading(false);
    }
  };

  const handleFileSelect = (selectedFile) => {
    if (!selectedFile) return;

    if (!ALLOWED_TYPES.includes(selectedFile.type)) {
      setError("Only images, PDF, Word (.doc/.docx), and text files are allowed.");
      return;
    }

    if (selectedFile.size > MAX_FILE_SIZE) {
      setError("File is too large. Maximum size is 5 MB.");
      return;
    }

    setFile(selectedFile);
    setError("");
    resetOutput();

    if (selectedFile.type.startsWith("image/")) {
      const reader = new FileReader();
      reader.onload = (e) => setFilePreview(e.target.result);
      reader.readAsDataURL(selectedFile);
    } else {
      setFilePreview(null);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    handleFileSelect(e.dataTransfer.files[0]);
  };

  const clearFile = () => {
    setFile(null);
    setFilePreview(null);
    resetOutput();
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const switchMode = (newMode) => {
    setMode(newMode);
    resetOutput();
    setError("");
  };

  const downloadQR = () => {
    const canvas = document.getElementById("qr-code");
    if (!canvas) return;

    const pngUrl = canvas
      .toDataURL("image/png")
      .replace("image/png", "image/octet-stream");

    const link = document.createElement("a");
    link.href = pngUrl;
    link.download = "qr-code.png";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const formatFileSize = (bytes) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className="page">
      <div className="container">
        <header className="header">
          <div className="logo">⬡</div>
          <h1>QR Code Generator</h1>
          <p className="subtitle">Create QR codes from text, URLs, images, or documents</p>
        </header>

        <div className="card">
          <div className="tabs">
            <button
              className={`tab ${mode === "text" ? "active" : ""}`}
              onClick={() => switchMode("text")}
            >
              Text / URL
            </button>
            <button
              className={`tab ${mode === "file" ? "active" : ""}`}
              onClick={() => switchMode("file")}
            >
              File Upload
            </button>
          </div>

          <div className="content">
            <div className="input-panel">
              {mode === "text" ? (
                <div className="text-input-group">
                  <label htmlFor="qr-text">Enter URL or Text</label>
                  <input
                    id="qr-text"
                    type="text"
                    placeholder="https://example.com or any text..."
                    value={text}
                    onChange={(e) => {
                      setText(e.target.value);
                      setError("");
                    }}
                    onKeyDown={(e) => e.key === "Enter" && !isUploading && generateQR()}
                  />
                </div>
              ) : (
                <div className="file-section">
                  <div
                    className={`dropzone ${isDragging ? "dragging" : ""} ${file ? "has-file" : ""}`}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={handleDrop}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*,.pdf,.doc,.docx,.txt"
                      hidden
                      onChange={(e) => handleFileSelect(e.target.files[0])}
                    />

                    {file ? (
                      <div className="file-info">
                        {filePreview ? (
                          <img src={filePreview} alt="Preview" className="file-thumb" />
                        ) : (
                          <div className="pdf-icon">
                            {file.type === "application/pdf" ? "PDF" : "DOC"}
                          </div>
                        )}
                        <div className="file-details">
                          <span className="file-name">{file.name}</span>
                          <span className="file-size">{formatFileSize(file.size)}</span>
                        </div>
                        <button
                          className="clear-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            clearFile();
                          }}
                        >
                          ✕
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="upload-icon">↑</div>
                        <p className="drop-text">
                          <strong>Click to upload</strong> or drag & drop
                        </p>
                        <p className="drop-hint">
                          Images, PDF, Word & text files — up to 5 MB
                        </p>
                      </>
                    )}
                  </div>
                  <p className="file-note">
                    Files are hosted on your network. QR codes use your Wi-Fi IP so phones can open them. Keep this app running while sharing.
                  </p>
                  {serverConfig?.localIp && (
                    <p className="file-note network-hint">
                      Share URL base: <strong>http://{serverConfig.localIp}:{serverConfig.port}</strong>
                    </p>
                  )}
                </div>
              )}

              {error && <div className="error-msg">{error}</div>}

              <button
                className="btn-primary"
                onClick={generateQR}
                disabled={isUploading}
              >
                {isUploading ? "Uploading..." : "Generate QR Code"}
              </button>
            </div>

            <div className="qr-panel">
              {qrValue ? (
                <div className="qr-result">
                  <div className="qr-wrapper">
                    <QRCodeCanvas
                      id="qr-code"
                      value={qrValue}
                      size={220}
                      level="M"
                      includeMargin
                    />
                  </div>
                  {mode === "file" && fileUrl && (
                    <>
                      <p className="qr-url" title={fileUrl}>
                        {fileUrl}
                      </p>
                      <a className="btn-secondary open-link" href={fileUrl} target="_blank" rel="noreferrer">
                        Open file
                      </a>
                    </>
                  )}
                  <button className="btn-secondary" onClick={downloadQR}>
                    ↓ Download QR
                  </button>
                </div>
              ) : (
                <div className="qr-placeholder">
                  <div className="placeholder-grid">
                    {Array.from({ length: 25 }).map((_, i) => (
                      <span key={i} className={i % 3 === 0 ? "dark" : ""} />
                    ))}
                  </div>
                  <p>Your QR code will appear here</p>
                </div>
              )}
            </div>
          </div>
        </div>

        <footer className="footer">
          <a
            href="https://digitalheroesco.com"
            target="_blank"
            rel="noreferrer"
          >
            Built for Digital Heroes
          </a>
          <div className="author">
            <p>Bicky Kumar</p>
            <p>bicky.kumar@gmail.com</p>
          </div>
        </footer>
      </div>
    </div>
  );
}

export default App;
