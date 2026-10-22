import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { 
  X, 
  Smartphone, 
  Share2, 
  PlusSquare, 
  Check, 
  Copy, 
  ExternalLink,
  ShieldCheck,
  Sparkles,
  Info,
  Lock
} from 'lucide-react';

interface MobileInstallModalProps {
  isOpen: boolean;
  onClose: () => void;
  sharedUrl: string;
  devUrl: string;
}

export const MobileInstallModal: React.FC<MobileInstallModalProps> = ({
  isOpen,
  onClose,
  sharedUrl,
  devUrl
}) => {
  const [selectedMode, setSelectedMode] = useState<'public' | 'dev'>('public');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);

  const activeUrl = selectedMode === 'public' ? sharedUrl : devUrl;

  useEffect(() => {
    if (isOpen && activeUrl) {
      QRCode.toDataURL(activeUrl, {
        width: 240,
        margin: 2,
        color: {
          dark: '#1e3a8a',
          light: '#ffffff'
        }
      })
        .then(url => setQrDataUrl(url))
        .catch(err => console.error('Failed to generate QR code:', err));
    }
  }, [isOpen, activeUrl]);

  if (!isOpen) return null;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(activeUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in">
      <div 
        className="bg-white rounded-3xl max-w-lg w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-slate-200 p-6 sm:p-7 relative"
        role="dialog"
        aria-modal="true"
      >
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-slate-400 hover:text-slate-600 p-1.5 rounded-full hover:bg-slate-100 transition-colors cursor-pointer"
          aria-label="Close modal"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Modal Header */}
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-md shadow-blue-500/20 shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900">
              Install on your iPhone
            </h2>
            <p className="text-xs text-slate-500">
              Add to Home Screen for a native full-screen app experience
            </p>
          </div>
        </div>

        {/* Mode Selector Tabs */}
        <div className="mt-4 p-1 rounded-xl bg-slate-100 flex gap-1">
          <button
            onClick={() => setSelectedMode('public')}
            className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              selectedMode === 'public'
                ? 'bg-white text-blue-700 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>Public Link (No Login)</span>
          </button>
          <button
            onClick={() => setSelectedMode('dev')}
            className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              selectedMode === 'dev'
                ? 'bg-white text-blue-700 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Lock className="w-3.5 h-3.5 text-slate-500" />
            <span>Dev Link (Google Sign-In)</span>
          </button>
        </div>

        {/* Notice for Public Link if not shared yet */}
        {selectedMode === 'public' && (
          <div className="mt-3 p-3 rounded-xl bg-amber-50 border border-amber-200/80 text-amber-900 text-xs leading-relaxed flex items-start gap-2.5">
            <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong className="font-semibold block text-amber-950">Important to avoid &ldquo;URL not found&rdquo;:</strong>
              Click the <span className="font-bold underline">Share</span> button in the top-right corner of Google AI Studio to publish the app. Once shared, this public link will open on any phone without login!
            </div>
          </div>
        )}

        {selectedMode === 'dev' && (
          <div className="mt-3 p-3 rounded-xl bg-blue-50 border border-blue-200/80 text-blue-900 text-xs leading-relaxed flex items-start gap-2.5">
            <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
            <div>
              Sign in once with your Google account in iPhone Safari. Once logged in, tap <strong>&ldquo;Add to Home Screen&rdquo;</strong> to stay logged in permanently.
            </div>
          </div>
        )}

        {/* QR Code Section */}
        <div className="my-4 p-4 rounded-2xl bg-slate-50 border border-slate-200/90 flex flex-col sm:flex-row items-center gap-4 text-center sm:text-left">
          {qrDataUrl ? (
            <div className="bg-white p-2 rounded-xl border border-slate-200 shadow-2xs shrink-0">
              <img 
                src={qrDataUrl} 
                alt="QR Code to open on iPhone" 
                className="w-32 h-32 block"
              />
            </div>
          ) : (
            <div className="w-32 h-32 bg-slate-200 animate-pulse rounded-xl shrink-0" />
          )}

          <div className="flex-1">
            <h3 className="text-sm font-bold text-slate-900 flex items-center justify-center sm:justify-start gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span>Scan with iPhone Camera</span>
            </h3>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              Open your iPhone&apos;s standard <strong>Camera</strong> app, point it at this QR code, and tap the yellow banner to open in Safari.
            </p>

            <div className="mt-3 flex flex-wrap gap-2 justify-center sm:justify-start">
              <button
                onClick={handleCopyLink}
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-all shadow-xs cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-white" />
                    <span>Link Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Link</span>
                  </>
                )}
              </button>

              <a
                href={activeUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 font-medium px-2 py-1.5 rounded-lg hover:bg-slate-200/60 transition-colors"
              >
                <span>Open in Tab</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </div>

        {/* Step-by-Step iPhone Installation */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            How to Install on iPhone Safari
          </h3>

          <div className="p-3 rounded-xl border border-slate-200 bg-white shadow-2xs flex items-start gap-3">
            <div className="w-6 h-6 rounded-lg bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
              1
            </div>
            <div className="text-xs text-slate-700 leading-relaxed">
              Open the link in <strong>Safari</strong> on your iPhone.
            </div>
          </div>

          <div className="p-3 rounded-xl border border-slate-200 bg-white shadow-2xs flex items-start gap-3">
            <div className="w-6 h-6 rounded-lg bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
              <Share2 className="w-3.5 h-3.5 text-blue-700" />
            </div>
            <div className="text-xs text-slate-700 leading-relaxed">
              Tap the <strong>Share</strong> icon at the bottom of the screen (the square with an arrow pointing up).
            </div>
          </div>

          <div className="p-3 rounded-xl border border-slate-200 bg-white shadow-2xs flex items-start gap-3">
            <div className="w-6 h-6 rounded-lg bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
              <PlusSquare className="w-3.5 h-3.5 text-blue-700" />
            </div>
            <div className="text-xs text-slate-700 leading-relaxed">
              Scroll down and tap <strong>&ldquo;Add to Home Screen&rdquo;</strong> (or <em>&ldquo;Adicionar à Tela de Início&rdquo;</em>).
            </div>
          </div>

          <div className="p-3 rounded-xl border border-slate-200 bg-white shadow-2xs flex items-start gap-3">
            <div className="w-6 h-6 rounded-lg bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            </div>
            <div className="text-xs text-slate-700 leading-relaxed">
              Tap <strong>&ldquo;Add&rdquo;</strong> in the top-right corner. The app icon will now appear on your iPhone screen!
            </div>
          </div>
        </div>

        {/* Footer info */}
        <div className="mt-5 pt-3.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span>iPhone iOS Safari &bull; Progressive Web App</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 font-semibold text-slate-700 transition-colors cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};
