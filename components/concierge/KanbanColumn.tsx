
import React from 'react';

interface KanbanColumnProps {
    title: string;
    count: number;
    colorClass: string;
    children: React.ReactNode;
    isDropTarget?: boolean;
    onDragOver?: (e: React.DragEvent<HTMLDivElement>) => void;
    onDragLeave?: (e: React.DragEvent<HTMLDivElement>) => void;
    onDrop?: (e: React.DragEvent<HTMLDivElement>) => void;
}

export const KanbanColumn: React.FC<KanbanColumnProps> = ({
    title,
    count,
    colorClass,
    children,
    isDropTarget = false,
    onDragOver,
    onDragLeave,
    onDrop,
}) => {
    return (
        <div
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
            className={`flex-1 flex flex-col rounded-xl min-w-[160px] h-full max-h-full transition-colors ${
                isDropTarget
                    ? 'bg-indigo-50 ring-2 ring-indigo-400 ring-inset'
                    : 'bg-gray-100'
            }`}
        >
            <div className={`flex items-center justify-between p-1.5 border-b-4 ${colorClass} bg-white rounded-t-xl sticky top-0 z-10 shadow-sm`}>
                <h3 className="flex items-center gap-1.5 font-bold text-gray-700 text-xs">
                    {title} <span className="text-[10px] font-medium text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded-full border">{count}</span>
                </h3>
            </div>
            <div className="p-1.5 space-y-2 overflow-y-auto flex-grow custom-scrollbar">
                {children}
            </div>
        </div>
    );
};
