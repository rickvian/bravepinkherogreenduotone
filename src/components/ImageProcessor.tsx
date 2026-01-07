import { useState, useRef, useCallback, useEffect } from 'react';
import { Upload, Download, Palette, X, ChevronUp, ChevronDown, Repeat } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { toast } from 'sonner';
import { colorPresets } from '@/lib/colors';

interface ImageProcessorProps {
  processedImageUrl: string | null;
  onImageProcessed: (imageUrl: string | null) => void;
  currentFile: File | null;
  onFileChange: (file: File | null) => void;
  isFullscreen?: boolean;
}

export const ImageProcessor = ({ processedImageUrl, onImageProcessed, currentFile, onFileChange, isFullscreen = false }: ImageProcessorProps) => {
  const [dragActive, setDragActive] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [pinkIntensity, setPinkIntensity] = useState([70]);
  const [greenIntensity, setGreenIntensity] = useState([70]);
  const [contrast, setContrast] = useState([100]);
  const [brightness, setBrightness] = useState([100]);
  const [controlsExpanded, setControlsExpanded] = useState(false);
  const [colorsFlipped, setColorsFlipped] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState(colorPresets[0]);

  const [color2Name, color1Name] = selectedPreset.name.split(' & ');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<NodeJS.Timeout | null>(null);

  const processImage = useCallback(async (file: File, settings?: {
    pinkIntensity?: number;
    greenIntensity?: number;
    contrast?: number;
    brightness?: number;
  }) => {
    const finalSettings = {
      pinkIntensity: settings?.pinkIntensity ?? pinkIntensity[0],
      greenIntensity: settings?.greenIntensity ?? greenIntensity[0],
      contrast: settings?.contrast ?? contrast[0],
      brightness: settings?.brightness ?? brightness[0]
    };
    setProcessing(true);
    
    try {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      const img = new Image();
      
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        img.src = URL.createObjectURL(file);
      });

      // Resize for performance while maintaining aspect ratio
      const maxDimension = 1200;
      const scale = Math.min(maxDimension / img.width, maxDimension / img.height, 1);
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;

      ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
      
      const imageData = ctx?.getImageData(0, 0, canvas.width, canvas.height);
      if (!imageData) throw new Error('Failed to get image data');

      const data = imageData.data;
      
      // Apply enhanced duotone processing
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        
        // Convert to grayscale using luminance formula
        const gray = 0.299 * r + 0.587 * g + 0.114 * b;
        
        // Apply proper contrast adjustment (pivot around 128)
        const contrastFactor = finalSettings.contrast / 100;
        let adjustedGray = ((gray - 128) * contrastFactor) + 128;
        
        // Apply brightness adjustment
        const brightnessAdjust = (finalSettings.brightness - 100) * 1.28; // Scale for better effect
        adjustedGray += brightnessAdjust;
        
        // Clamp values
        adjustedGray = Math.min(255, Math.max(0, adjustedGray));
        
        // Create a more pronounced S-curve for better contrast
        let normalizedGray = adjustedGray / 255;
        // Apply S-curve to enhance mid-tone separation
        normalizedGray = normalizedGray < 0.5 
          ? 2 * normalizedGray * normalizedGray 
          : 1 - 2 * (1 - normalizedGray) * (1 - normalizedGray);
        
        // Apply intensity controls with better color preservation
        const pinkFactor = finalSettings.pinkIntensity / 100;
        const greenFactor = finalSettings.greenIntensity / 100;
        
        // Create more balanced color transitions
        let blendRatio;
        if (normalizedGray < 0.4) {
          // Dark areas - stronger green dominance
          blendRatio = (normalizedGray / 0.4) * 0.15 * greenFactor;
        } else if (normalizedGray > 0.8) {
          // Bright areas - more controlled pink
          blendRatio = 0.5 + ((normalizedGray - 0.8) / 0.2) * 0.35 * pinkFactor;
        } else {
          // Mid-tones - favor green more
          const midFactor = (normalizedGray - 0.4) / 0.4;
          blendRatio = 0.15 + midFactor * 0.35;
        }
        
        // Get colors from selected preset
        const { color1, color2 } = selectedPreset.colors;

        const color1R = colorsFlipped ? color2.r : color1.r;
        const color1G = colorsFlipped ? color2.g : color1.g;
        const color1B = colorsFlipped ? color2.b : color1.b;
        
        const color2R = colorsFlipped ? color1.r : color2.r;
        const color2G = colorsFlipped ? color1.g : color2.g;
        const color2B = colorsFlipped ? color1.b : color2.b;
        
        // Enhanced color mixing with individual saturation control
        const duotoneR = Math.round(color1R + (color2R - color1R) * blendRatio);
        const duotoneG = Math.round(color1G + (color2G - color1G) * blendRatio);
        const duotoneB = Math.round(color1B + (color2B - color1B) * blendRatio);
        
        // Apply individual saturation based on which color dominates
        let finalR, finalG, finalB;
        if (blendRatio < 0.5) {
          // Green dominant - apply green saturation control
          const greenSaturation = greenFactor;
          finalR = Math.round(adjustedGray + (duotoneR - adjustedGray) * greenSaturation);
          finalG = Math.round(adjustedGray + (duotoneG - adjustedGray) * greenSaturation);
          finalB = Math.round(adjustedGray + (duotoneB - adjustedGray) * greenSaturation);
        } else {
          // Pink dominant - apply pink saturation control
          const pinkSaturation = pinkFactor;
          finalR = Math.round(adjustedGray + (duotoneR - adjustedGray) * pinkSaturation);
          finalG = Math.round(adjustedGray + (duotoneG - adjustedGray) * pinkSaturation);
          finalB = Math.round(adjustedGray + (duotoneB - adjustedGray) * pinkSaturation);
        }
        
        data[i] = Math.min(255, Math.max(0, finalR));
        data[i + 1] = Math.min(255, Math.max(0, finalG));
        data[i + 2] = Math.min(255, Math.max(0, finalB));
        // Alpha channel (data[i + 3]) remains unchanged
      }
      
      ctx?.putImageData(imageData, 0, 0);
      
      // Get processed image without compression
      const processedDataUrl = canvas.toDataURL('image/png');
      
      // Append timestamp hash to force image re-render
      const imageUrlWithHash = `${processedDataUrl}#${Date.now()}`;
      
      onImageProcessed(imageUrlWithHash);
      
    } catch (error) {
      toast("Failed to process image. Please try again.");
    } finally {
      setProcessing(false);
    }
  }, [pinkIntensity, greenIntensity, contrast, brightness, colorsFlipped, selectedPreset]);

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    
    const file = e.dataTransfer.files[0];
    handleFile(file);
  };

  const handleFile = (file: File) => {
    if (!file) return;
    
    if (file.size > 50 * 1024 * 1024) {
      toast("File too large! Maximum size is 50MB.");
      return;
    }
    
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast("Unsupported format! Please use JPEG, PNG, or WebP.");
      return;
    }
    
    onFileChange(file);
    processImage(file);
  };

  // Debounced auto-apply when sliders change
  useEffect(() => {
    if (!currentFile) {
      return;
    }

    // Clear existing timeout
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }

    // Set new timeout for auto-apply
    debounceRef.current = setTimeout(() => {
      processImage(currentFile, {
        pinkIntensity: pinkIntensity[0],
        greenIntensity: greenIntensity[0],
        contrast: contrast[0],
        brightness: brightness[0]
      });
    }, 300);

    // Cleanup function
    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
    };
  }, [pinkIntensity, greenIntensity, contrast, brightness, processImage]);

  const downloadImage = () => {
    if (!processedImageUrl) return;
    
    // Remove hash from URL for download
    const cleanUrl = processedImageUrl.split('#')[0];
    
    const link = document.createElement('a');
    link.download = 'brave-pink-hero-green-processed.png';
    link.href = cleanUrl;
    link.click();
    toast("Image downloaded! 📸");
  };

  const clearImage = () => {
    onImageProcessed(null);
    onFileChange(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Normal layout (not fullscreen)
  if (!isFullscreen) {
    return (
      <div className="space-y-4">
        {/* Drop Zone - Only show when no image */}
        {!processedImageUrl && (
          <Card 
            data-testid="drop-zone"
            className={`border-2 border-dashed transition-all duration-300 ${
              dragActive 
                ? 'border-primary bg-primary/5 shadow-glow' 
                : 'border-border hover:border-primary/50'
            }`}
            onDragEnter={handleDrag}
            onDragLeave={handleDrag}
            onDragOver={handleDrag}
            onDrop={handleDrop}
          >
            <div className="p-8 md:p-12 text-center">
              <Upload className="mx-auto h-10 w-10 md:h-12 md:w-12 text-muted-foreground mb-4" />
              <h3 className="text-lg font-semibold mb-2">Drop your image here</h3>
              <p className="text-sm text-muted-foreground mb-4">
                Supports JPEG, PNG, WebP up to 50MB
              </p>
              <Button
                onClick={() => fileInputRef.current?.click()}
                className="bg-gradient-primary hover:shadow-glow transition-all duration-300"
              >
                Browse Files
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                data-testid="file-input"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => handleFile(e.target.files?.[0]!)}
              />
            </div>
          </Card>
        )}
      </div>
    );
  }

  // Fullscreen layout
  return (
    <div className="h-screen w-screen relative overflow-hidden bg-gray-900">
      {/* Background Image */}
      {processedImageUrl && (
        <img 
          src={processedImageUrl}
          alt="Background"
          className="absolute inset-0 w-full h-full object-contain object-top"
        />
      )}
      
      {/* Debug info */}
      {process.env.NODE_ENV === 'development' && (
        <div className="absolute top-16 left-4 text-white text-xs bg-black/50 p-2 rounded">
          Processed Image: {processedImageUrl ? 'exists' : 'null'}<br/>
          Fullscreen: {isFullscreen ? 'true' : 'false'}
        </div>
      )}
      
      {/* Fallback if no image */}
      {!processedImageUrl && (
        <div className="absolute inset-0 flex items-center justify-center text-white">
          <div className="text-center">
            <Upload className="mx-auto h-12 w-12 mb-4 opacity-50" />
            <p className="text-lg opacity-50">Loading image...</p>
          </div>
        </div>
      )}
      
      {/* Close Button */}
      <Button
        data-testid="clear-button"
        onClick={clearImage}
        variant="outline"
        size="sm"
        className="fixed top-4 right-4 z-50 bg-black/20 backdrop-blur-sm border-white/20 text-white hover:bg-black/40"
      >
        <X className="h-4 w-4" />
      </Button>

      {/* Controls Panel with Glass Effect */}
      <div 
        className={`fixed left-1/2 -translate-x-1/2 transition-all duration-300 bg-black/20 backdrop-blur-lg border-t border-white/10 w-full max-w-[400px] bottom-[74px] ${
          controlsExpanded ? 'flex-1' : 'flex-none'
        }`}
        data-testid="control-panel"
      >
        <div>
          {/* Toggle Header */}
          <button
            data-testid="controls-toggle"
            onClick={() => setControlsExpanded(!controlsExpanded)}
            className="w-full p-4 flex items-center justify-between text-white hover:bg-white/10 transition-colors"
          >
            <div className="flex items-center gap-2">
              <Palette className="h-5 w-5" />
              <span className="font-medium">Adjust Colors</span>
            </div>
            {controlsExpanded ? (
              <ChevronDown className="h-5 w-5" />
            ) : (
              <ChevronUp className="h-5 w-5" />
            )}
          </button>

          {/* Expandable Content */}
          <div 
            data-testid="controls-content"
            className={`overflow-hidden transition-all duration-300 ${
              controlsExpanded ? 'opacity-100' : 'max-h-0 opacity-0'
            }`}
          >
            <div className="p-6 space-y-6 pb-10">
              {/* Color Preset Selector */}
              <div>
                <label className="text-sm font-medium text-white mb-3 block">Color Preset</label>
                <div className="grid grid-cols-2 gap-2">
                  {colorPresets.map((preset) => (
                    <Button
                      key={preset.name}
                      variant={selectedPreset.name === preset.name ? 'default' : 'outline'}
                      size="sm"
                      onClick={() => {
                        setSelectedPreset(preset);
                        if (currentFile) {
                          processImage(currentFile);
                        }
                      }}
                      className={`text-xs h-auto py-2 ${
                        selectedPreset.name === preset.name
                          ? 'bg-gradient-primary'
                          : 'bg-white/10 border-white/20'
                      }`}
                    >
                      {preset.name}
                    </Button>
                  ))}
                </div>
              </div>

              {/* Color Flip Toggle */}
              <div className="mb-6">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-medium text-white flex items-center gap-2">
                    <Repeat className="h-4 w-4" />
                    {colorsFlipped ? `${color1Name} & ${color2Name}` : `${color2Name} & ${color1Name}`}
                  </label>
                  <Switch
                    checked={colorsFlipped}
                    onCheckedChange={(checked) => {
                      setColorsFlipped(checked);
                      if (currentFile) {
                        processImage(currentFile);
                      }
                    }}
                    className="data-[state=checked]:bg-pink-500"
                  />
                </div>
              </div>

              {/* Sliders */}
              <div className="space-y-6">
                <div>
                  <label className="text-sm font-medium text-white flex items-center justify-between mb-3">
                    <span className="flex items-center gap-2">
                      <Palette className={`h-4 w-4 ${colorsFlipped ? "text-green-300" : "text-pink-300"}`} />
                      {colorsFlipped ? color1Name : color2Name} Intensity
                    </span>
                    <span className={`font-bold ${colorsFlipped ? "text-green-300" : "text-pink-300"}`}>{pinkIntensity[0]}%</span>
                  </label>
                  <Slider
                    data-testid="pink-slider"
                    value={pinkIntensity}
                    onValueChange={setPinkIntensity}
                    max={100}
                    step={1}
                    className="w-full"
                  />
                </div>
                
                <div>
                  <label className="text-sm font-medium text-white flex items-center justify-between mb-3">
                    <span className="flex items-center gap-2">
                      <Palette className={`h-4 w-4 ${colorsFlipped ? "text-pink-300" : "text-green-300"}`} />
                      {colorsFlipped ? color2Name : color1Name} Intensity
                    </span>
                    <span className={`font-bold ${colorsFlipped ? "text-pink-300" : "text-green-300"}`}>{greenIntensity[0]}%</span>
                  </label>
                  <Slider
                    data-testid="green-slider"
                    value={greenIntensity}
                    onValueChange={setGreenIntensity}
                    max={100}
                    step={1}
                    className="w-full"
                  />
                </div>
                
                <div>
                  <label className="text-sm font-medium text-white flex items-center justify-between mb-3">
                    <span>Contrast</span>
                    <span className="text-white font-bold">{contrast[0]}%</span>
                  </label>
                  <Slider
                    data-testid="contrast-slider"
                    value={contrast}
                    onValueChange={setContrast}
                    min={50}
                    max={150}
                    step={1}
                    className="w-full"
                  />
                </div>
                
                <div>
                  <label className="text-sm font-medium text-white flex items-center justify-between mb-3">
                    <span>Brightness</span>
                    <span className="text-white font-bold">{brightness[0]}%</span>
                  </label>
                  <Slider
                    data-testid="brightness-slider"
                    value={brightness}
                    onValueChange={setBrightness}
                    min={50}
                    max={150}
                    step={1}
                    className="w-full"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Fixed Bottom Action Buttons */}
      <div data-testid="floating-button-container" className="fixed bottom-0 left-0 right-0 p-4 bg-black/30 backdrop-blur-sm border-t border-white/10">
        <div className="flex gap-3">
          <Button
            onClick={() => fileInputRef.current?.click()}
            variant="outline"
            className="flex-1 bg-white/10 backdrop-blur-sm border-white/20 text-white hover:bg-white/20"
          >
            <Upload className="h-4 w-4 mr-2" />
            New Image
          </Button>
          <Button
            data-testid="download-button"
            onClick={downloadImage}
            disabled={!processedImageUrl || processing}
            className="flex-1 bg-gradient-primary hover:shadow-glow"
          >
            <Download className="h-4 w-4 mr-2" />
            {processing ? 'Processing...' : 'Download'}
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => handleFile(e.target.files?.[0]!)}
          />
        </div>
      </div>
    </div>
  );
};