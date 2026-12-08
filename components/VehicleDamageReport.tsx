
import React, { useRef, useState, useEffect } from 'react';
import { VehicleDamagePoint } from '../types';
import { XCircle } from 'lucide-react';
import PorscheFrames from './PorscheFrames';
import AsyncImage from './AsyncImage';
import { getHexFromColorName, getMarkerColorClass, getMarkerHexColor } from '../utils/colorUtils';

interface DamageMarkerProps {
    point: VehicleDamagePoint;
    index: number;
    onUpdate?: (id: string, notes: string) => void;
    onRemove?: (id: string) => void;
    isReadOnly: boolean;
    colorClass: string;
}

const DamageMarker: React.FC<DamageMarkerProps> = ({ point, index, onUpdate, onRemove, isReadOnly, colorClass }) => {
    const [isEditing, setIsEditing] = useState(point.notes === '' && !!onUpdate);
    const [notes, setNotes] = useState(point.notes);
    const inputRef = useRef<HTMLInputElement>(null);

    const handleSave = () => {
        if (onUpdate) onUpdate(point.id, notes);
        setIsEditing(false);
    };

    const markerStyle: React.CSSProperties = {
        left: `${point.x}%`,
        top: `${point.y}%`,
        transform: 'translate(-50%, -50%)'
    };

    return (
        <div className="absolute group" style={markerStyle}>
            <div 
                className={`w-6 h-6 rounded-full border-2 border-white shadow-md ${!isReadOnly ? colorClass : ''} flex items-center justify-center text-white font-bold text-xs`}
                style={{ backgroundColor: isReadOnly ? (colorClass.includes('blue') ? '#3b82f6' : '#dc2626') : undefined }}
                onClick={() => !isReadOnly && onUpdate && setIsEditing(true)}
            >
                {index + 1}
            </div>
            
            {!isReadOnly && onRemove && (
                <button 
                    type="button" 
                    onClick={(e) => { e.stopPropagation(); onRemove(point.id); }} 
                    className="absolute -top-2 -right-2 opacity-0 group-hover:opacity-100 transition-opacity z-20"
                >
                    <XCircle size={20} className="text-red-600 bg-white rounded-full" />
                </button>
            )}
            
            {isEditing && !isReadOnly && onUpdate && (
                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-48 z-10">
                    <input
                        ref={inputRef}
                        type="text"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        onBlur={handleSave}
                        onKeyDown={(e) => e.key === 'Enter' && handleSave()}
                        className="w-full p-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 bg-white placeholder:text-slate-400 shadow-md outline-none focus:ring-2 focus:ring-indigo-500"
                        placeholder="Damage notes..."
                        autoFocus
                    />
                </div>
            )}
        </div>
    );
};

interface VehicleDamageReportProps {
    activePoints: VehicleDamagePoint[];
    onUpdate: (updatedPoints: VehicleDamagePoint[]) => void;
    isReadOnly: boolean;
    vehicleModel?: string;
    imageId?: string | null;
    imageUrl?: string | null;
    referencePoints?: { points: VehicleDamagePoint[], colorClass: string };
    activeColorClass?: string;
    vehicleColor?: string;
}

const VehicleDamageReport: React.FC<VehicleDamageReportProps> = ({ activePoints, onUpdate, isReadOnly, vehicleModel, imageId, imageUrl, referencePoints, activeColorClass, vehicleColor }) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const [imageLoadFailed, setImageLoadFailed] = useState(false);
    const [urlLoadFailed, setUrlLoadFailed] = useState(false);

    useEffect(() => {
        setImageLoadFailed(false);
    }, [imageId]);

    useEffect(() => {
        setUrlLoadFailed(false);
    }, [imageUrl]);
    
    // Determine dynamic colors
    const vehicleHex = getHexFromColorName(vehicleColor);
    const dynamicMarkerClass = getMarkerColorClass(vehicleHex);
    
    // Favor explicitly passed class, then dynamic fallback, then hardcoded red as last resort
    const effectiveActiveColorClass = activeColorClass || dynamicMarkerClass;
    const effectiveReferenceColorClass = referencePoints?.colorClass || 'bg-blue-500';

    const activeHexColor = getMarkerHexColor(vehicleHex);
    const referenceHexColor = '#3b82f6'; // blue-500 hex

    const handleContainerClick = (e: React.MouseEvent<HTMLDivElement>) => {
        if (isReadOnly || !containerRef.current) return;
        
        const rect = containerRef.current.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width) * 100;
        const y = ((e.clientY - rect.top) / rect.height) * 100;

        const newPoint: VehicleDamagePoint = {
            id: crypto.randomUUID(),
            x: Math.round(x * 100) / 100,
            y: Math.round(y * 100) / 100,
            notes: ''
        };
        onUpdate([...activePoints, newPoint]);
    };

    const handleUpdatePoint = (id: string, notes: string) => {
        onUpdate(activePoints.map(p => p.id === id ? { ...p, notes } : p));
    };

    const handleRemovePoint = (id: string) => {
        onUpdate(activePoints.filter(p => p.id !== id));
    };
    
    const activeNotes = activePoints.filter(p => p.notes);
    const referenceNotes = referencePoints ? referencePoints.points.filter(p => p.notes) : [];

    return (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-slate-900">
            <div
                className={`col-span-1 md:col-span-2 relative w-full mx-auto ${!isReadOnly ? 'cursor-crosshair' : ''}`}
                ref={containerRef}
                onClick={handleContainerClick}
            >
                <div 
                    className="relative w-full rounded-xl border border-slate-200 overflow-hidden shadow-sm"
                    style={{ backgroundColor: vehicleHex }}
                >
                    <div className="relative w-full mix-blend-multiply">
                        {imageId && !imageLoadFailed ? (
                            <AsyncImage
                                imageId={imageId}
                                alt="Vehicle Diagram"
                                className="w-full h-auto"
                                onMediaError={() => setImageLoadFailed(true)}
                            />
                        ) : imageUrl && !urlLoadFailed ? (
                            <img
                                src={imageUrl}
                                alt="Vehicle Diagram"
                                className="w-full h-auto"
                                onError={() => setUrlLoadFailed(true)}
                            />
                        ) : (
                            <PorscheFrames view="top" vehicleModel={vehicleModel} />
                        )}
                    </div>
                    
                    {referencePoints && referencePoints.points.map((point, index) => (
                        <DamageMarker key={point.id} point={point} index={index} isReadOnly={true} colorClass={effectiveReferenceColorClass} />
                    ))}

                    {activePoints.map((point, index) => (
                        <DamageMarker
                            key={point.id}
                            point={point}
                            index={index}
                            onUpdate={handleUpdatePoint}
                            onRemove={handleRemovePoint}
                            isReadOnly={isReadOnly}
                            colorClass={effectiveActiveColorClass}
                        />
                    ))}
                </div>
            </div>

            {(activeNotes.length > 0 || referenceNotes.length > 0) && (
                <div className="col-span-1 text-xs space-y-4 pt-1 bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-slate-900">
                     {referenceNotes.length > 0 && (
                        <div>
                            <h5 className="font-bold text-slate-900 mb-1.5 flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-blue-500 inline-block"></span>
                                Pre-existing Damage:
                            </h5>
                            <ol className="list-decimal list-inside space-y-1 text-slate-700">
                                {referenceNotes.map((p, index) => <li key={`ref-${p.id}`}><span className="font-bold text-slate-900">{`#${index + 1}:`}</span> {p.notes}</li>)}
                            </ol>
                        </div>
                    )}
                    {activeNotes.length > 0 && (
                        <div>
                            <h5 className="font-bold text-slate-900 mb-1.5 flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-amber-500 inline-block"></span>
                                {referenceNotes.length > 0 ? 'New Damage Recorded:' : 'Damage Recorded:'}
                            </h5>
                            <ol className="list-decimal list-inside space-y-1 text-slate-700">
                                {activeNotes.map((p, index) => <li key={p.id}><span className="font-bold text-slate-900">{`#${index + 1}:`}</span> {p.notes}</li>)}
                            </ol>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

export default VehicleDamageReport;