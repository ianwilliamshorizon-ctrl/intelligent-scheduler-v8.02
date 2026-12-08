import React, { useState, useEffect } from 'react';
import { ref, getDownloadURL } from 'firebase/storage';
import { storage } from '../core/config/firebaseConfig';
import { getImage } from '../utils/imageStore';
import { Loader2, Car } from 'lucide-react';

interface AsyncMediaProps {
    imageId?: string;
    mediaId?: string;
    alt?: string;
    className?: string;
    type?: 'photo' | 'video';
    fallback?: React.ReactNode;
    onMediaError?: () => void;
}

export const AsyncMedia: React.FC<AsyncMediaProps> = ({
    imageId: rawImageId,
    mediaId,
    alt = "Media",
    className,
    type,
    fallback,
    onMediaError
}) => {
    const imageId = rawImageId || mediaId || '';
    const [mediaUrl, setMediaUrl] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState(false);

    useEffect(() => {
        let isMounted = true;
        setMediaUrl(null);
        setError(false);
        setIsLoading(true);

        const markError = () => {
            if (!isMounted) return;
            setError(true);
            setIsLoading(false);
            onMediaError?.();
        };

        const loadMedia = async () => {
            if (!imageId) {
                markError();
                return;
            }

            if (imageId.startsWith('http://') || imageId.startsWith('https://') || imageId.startsWith('data:')) {
                if (isMounted) {
                    setMediaUrl(imageId);
                    setIsLoading(false);
                }
                return;
            }

            try {
                // 1. Try to load from Local IndexedDB (imageStore) first
                const localData = await getImage(imageId);
                if (localData && isMounted) {
                    setMediaUrl(localData);
                    setIsLoading(false);
                    return;
                }

                // 2. If not found locally, try Firebase Storage
                try {
                    const storageRef = ref(storage, `vehicle-media/${imageId}`);
                    const url = await getDownloadURL(storageRef);
                    if (isMounted) {
                        setMediaUrl(url);
                        setIsLoading(false);
                    }
                } catch {
                    markError();
                }
            } catch (err) {
                console.error("Error in AsyncMedia:", err);
                markError();
            }
        };

        loadMedia();
        return () => { isMounted = false; };
    }, [imageId]);

    if (isLoading) {
        return (
            <div className={`flex items-center justify-center animate-pulse bg-slate-100 ${className}`}>
                <Loader2 className="w-5 h-5 text-indigo-400 animate-spin" />
            </div>
        );
    }

    if (error || !mediaUrl) {
        if (fallback) return <>{fallback}</>;
        return (
            <div
                className={`flex flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 border border-slate-200 text-slate-500 p-3 min-h-[72px] ${className}`}
                title={alt || 'Default vehicle image'}
            >
                <Car size={28} className="text-slate-400 mb-1" strokeWidth={1.75} />
                <span className="text-[10px] font-semibold tracking-wide uppercase text-slate-400 text-center leading-tight">
                    No Vehicle Photo
                </span>
            </div>
        );
    }

    // Determine if it's a video based on explicit type, imageId or URL content
    const isVideo = type === 'video' || 
                   imageId.toLowerCase().includes('video') || 
                   mediaUrl.toLowerCase().includes('.mp4') || 
                   mediaUrl.toLowerCase().includes('.mov') ||
                   mediaUrl.toLowerCase().includes('.webm') ||
                   mediaUrl.startsWith('data:video');

    if (isVideo) {
        return (
            <video 
                src={mediaUrl} 
                className={className} 
                controls 
                playsInline
                preload="metadata"
            />
        );
    }

    return (
        <img 
            src={mediaUrl} 
            alt={alt} 
            className={className} 
            loading="lazy"
            onError={() => setError(true)}
        />
    );
};

export default AsyncMedia;
