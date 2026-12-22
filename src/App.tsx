import {
  FileImage,
  ImageOff,
  Layers,
  Lock,
  Moon,
  Scissors,
  ShieldAlert,
  Stamp,
  Sun,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { ImagePrivacyTool } from './components/ImagePrivacyTool';
import { ImagesToPdfTool } from './components/ImagesToPdfTool';
import { OrganizeTool } from './components/OrganizeTool';
import { RedactScrubTool } from './components/RedactScrubTool';
import { SplitTool } from './components/SplitTool';
import { WatermarkSignTool } from './components/WatermarkSignTool';

type ToolId = 'organize' | 'split' | 'watermark-sign' | 'redact' | 'images-to-pdf' | 'image-privacy';

const PDF_TOOLS: Array<{ id: ToolId; label: string; icon: typeof Layers }> = [
  { id: 'organize', label: 'Merge & Organize', icon: Layers },
  { id: 'split', label: 'Split & Extract', icon: Scissors },
  { id: 'watermark-sign', label: 'Watermark & Sign', icon: Stamp },
  { id: 'redact', label: 'Redact & Scrub', icon: ShieldAlert },
  { id: 'images-to-pdf', label: 'Images to PDF', icon: FileImage },
];

const IMAGE_TOOLS: Array<{ id: ToolId; label: string; icon: typeof ImageOff }> = [
  { id: 'image-privacy', label: 'EXIF Scrub & Compress', icon: ImageOff },
];

const ALL_TOOLS = [...PDF_TOOLS, ...IMAGE_TOOLS];

export default function App() {
  const [activeTool, setActiveTool] = useState<ToolId>('organize');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = window.localStorage.getItem('folio-theme');
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // Ignore storage access errors in restricted contexts
    }
    return 'light';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem('folio-theme', theme);
    } catch {
      // Ignore storage write errors
    }
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Tool navigation">
        <div className="brand-block">
          <div>
            <h2 className="brand-name">Folio</h2>
            <p className="brand-sub">Offline PDF &amp; Image Workbench</p>
          </div>
          <button
            type="button"
            className="mobile-theme-btn"
            aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            onClick={toggleTheme}
          >
            {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
          </button>
        </div>

        <div className="desktop-nav">
          <div className="nav-section-label">PDF Tools</div>
          <nav className="nav-list">
            {PDF_TOOLS.map((tool) => {
              const Icon = tool.icon;
              return (
                <button
                  key={tool.id}
                  type="button"
                  className={`nav-item${activeTool === tool.id ? ' active' : ''}`}
                  onClick={() => setActiveTool(tool.id)}
                >
                  <Icon size={16} />
                  <span>{tool.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="nav-section-label" style={{ marginTop: 8 }}>
            Image Tools
          </div>
          <nav className="nav-list">
            {IMAGE_TOOLS.map((tool) => {
              const Icon = tool.icon;
              return (
                <button
                  key={tool.id}
                  type="button"
                  className={`nav-item${activeTool === tool.id ? ' active' : ''}`}
                  onClick={() => setActiveTool(tool.id)}
                >
                  <Icon size={16} />
                  <span>{tool.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <nav className="compact-nav" aria-label="Tools">
          {ALL_TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                type="button"
                className={`nav-item${activeTool === tool.id ? ' active' : ''}`}
                onClick={() => setActiveTool(tool.id)}
              >
                <Icon size={15} />
                <span>{tool.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="privacy-note">
            <Lock size={14} />
            <span>
              <strong>Zero upload.</strong> Every file stays in browser memory and works offline.
            </span>
          </div>

          <button type="button" className="theme-btn" onClick={toggleTheme}>
            <span>{theme === 'light' ? 'Dark appearance' : 'Light appearance'}</span>
            {theme === 'light' ? <Moon size={14} /> : <Sun size={14} />}
          </button>
        </div>
      </aside>

      <main className="workspace">
        <div className="workspace-inner">
          {activeTool === 'organize' && <OrganizeTool />}
          {activeTool === 'split' && <SplitTool />}
          {activeTool === 'watermark-sign' && <WatermarkSignTool />}
          {activeTool === 'redact' && <RedactScrubTool />}
          {activeTool === 'images-to-pdf' && <ImagesToPdfTool />}
          {activeTool === 'image-privacy' && <ImagePrivacyTool />}
        </div>
      </main>
    </div>
  );
}
