import React from 'react';
import AsyncMedia from './AsyncMedia';

interface AsyncImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
    imageId: string;
    fallback?: React.ReactNode;
    onMediaError?: () => void;
}

const AsyncImage: React.FC<AsyncImageProps> = ({ imageId, fallback, onMediaError, ...props }) => {
    // Forward all image attributes to AsyncMedia's image renderer
    // Note: AsyncMedia currently only supports className and alt from standard img props
    return (
        <AsyncMedia 
            imageId={imageId} 
            className={props.className} 
            alt={props.alt}
            fallback={fallback}
            onMediaError={onMediaError}
        />
    );
};

export default AsyncImage;
