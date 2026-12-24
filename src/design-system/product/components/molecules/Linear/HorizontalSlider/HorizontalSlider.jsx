import React, { useState, useRef } from 'react';
import { SunLight, HalfMoon } from 'iconoir-react';
import SliderHandle from '../../../atoms/SliderHandle/SliderHandle.jsx';
import './HorizontalSlider.css';
import { clampValue, keyboardValue } from '../../../../utils/range.js';

const HorizontalSlider = ({ 
    leftIcon = <HalfMoon width={24} height={24} strokeWidth={1.5} color="#515151" />, // Default Left
    rightIcon = /** @type {import('react').ReactNode} */ (<SunLight width={24} height={24} strokeWidth={1.5} color="white" />), // Default Right
    handlePosition = "in-left",
    variant = "standard", 
    showIcons = true,
    iconFade = true,
    showValue = true, // New prop: Default to true to maintain existing behavior elsewhere
    width = "100%", 
    height = "116px",
    value, // Controlled value from parent
    onChange, // Callback to update parent state
    min = 0,
    max = 100,
    step,
    unit = '%',
    disabled = false,
    'aria-label': ariaLabel = 'Value'
}) => {
    // sliderPos: 0 (Left) to 100 (Right)
    // Use controlled value if provided, otherwise use internal state
    const [internalSliderPos, setInternalSliderPos] = useState(() => min + (max - min) / 2);
    const currentValue = clampValue(value !== undefined ? value : internalSliderPos, min, max);
    const sliderPos = max > min ? ((currentValue - min) / (max - min)) * 100 : 0;
    const sliderRef = useRef(null);
    const pointerId = useRef(null);
    const [isDragging, setIsDragging] = useState(false);
    const startX = useRef(0);
    const startSliderPos = useRef(0);

    const isBlind = variant === 'blind';

    const updateValue = (next) => {
        const normalized = clampValue(next, min, max, step);
        if (value === undefined) setInternalSliderPos(normalized);
        onChange?.(normalized);
    };
    const handlePointerDown = (e) => {
        if (disabled || !e.isPrimary || e.button !== 0) return;
        pointerId.current = e.pointerId;
        setIsDragging(true);
        startX.current = e.clientX;
        startSliderPos.current = currentValue;
        e.currentTarget.focus();
        e.currentTarget.setPointerCapture(e.pointerId);
    };
    const handlePointerMove = (e) => {
        if (disabled || pointerId.current !== e.pointerId || !sliderRef.current) return;
        const sliderWidth = sliderRef.current.getBoundingClientRect().width;
        if (!sliderWidth) return;
        updateValue(startSliderPos.current + ((e.clientX - startX.current) / sliderWidth) * (max - min));
    };
    const handlePointerUp = (e) => {
        if (pointerId.current !== e.pointerId) return;
        pointerId.current = null;
        setIsDragging(false);
        if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    };
    const handleKeyDown = (e) => {
        if (disabled) return;
        const next = keyboardValue(e.key, currentValue, min, max, step);
        if (next !== null) {
            e.preventDefault();
            updateValue(next);
        }
    };
    const displayValue = Number(currentValue.toFixed(4));

    // Handle Position Logic
    const getHandleStyle = () => {
        const baseStyle = { left: `${sliderPos}%` };
        
        // Handle Rotation & Offset Logic
        // The handle is natively a horizontal bar (58px wide).
        // For HorizontalSlider, we rotate it 90deg to be a vertical bar.
        
        // Position relative to the split line:
        // "in-left": 10px LEFT of split line. (Was 6px, increased by 4px)
        // "in-right": 10px RIGHT of split line.
        
        const offset = handlePosition === 'in-left' ? '-10px' : '10px';
        
        return {
            ...baseStyle,
            // 1. Center the container at the point (-50%, -50%)
            // 2. Apply offset (X axis)
            // 3. Rotate 90deg (Vertical Handle)
            transform: `translate(calc(-50% + ${offset}), -50%) rotate(90deg)`
        };
    };
    
    // Icon Animations (Left / Right)
    const getLeftIconStyle = () => {
        let left = '24px';
        let opacity = 1;

        if (sliderPos <= 50) {
            // 0 to 50: Left Icon fades IN (if enabled). Fixed at 24px.
            opacity = iconFade ? sliderPos / 50 : 1;
            left = '24px';
        } else {
            // 50 to 100: Left Icon moves RIGHT to Center (50% - 12px).
            const ratio = (sliderPos - 50) / 50;
            // Interpolate from 24px to calc(50% - 12px)
            left = `calc(24px + (${ratio} * (50% - 36px)))`;
            opacity = 1;
        }
        return { left, opacity };
    };

    const getRightIconStyle = () => {
        let right = '24px';
        let opacity = 1;

        if (sliderPos <= 50) {
            // 0 to 50: Right Icon moves LEFT from Center. Opacity 1.
            const ratio = sliderPos / 50; 
            // We want 124 -> 24.
            const px = 124 - (100 * ratio);
            right = `${px}px`;
            opacity = 1;
        } else {
            // 50 to 100: Right Icon fixed at Right. Fades OUT (if enabled).
            const ratio = (sliderPos - 50) / 50;
            opacity = iconFade ? (1 - ratio) : 1;
            right = '24px';
        }
        return { right, opacity };
    };

    return (
        <div className="horizontal-slider-wrapper">
            <div
                className={`horizontal-slider-container ${variant}`}
                ref={sliderRef}
                role="slider"
                tabIndex={disabled ? -1 : 0}
                aria-label={ariaLabel}
                aria-valuemin={min}
                aria-valuemax={max}
                aria-valuenow={currentValue}
                aria-disabled={disabled}
                onKeyDown={handleKeyDown}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onLostPointerCapture={handlePointerUp}
                style={{ 
                    cursor: disabled ? 'not-allowed' : isDragging ? 'grabbing' : 'grab',
                    opacity: disabled ? 0.6 : 1,
                    width: width,
                    height: height
                }}
            >
                {/* Frames */}
                <div
                    className="horizontal-slider-frame-left"
                    style={{ 
                        width: `${sliderPos}%`,
                        display: isBlind ? 'flex' : undefined,
                        flexDirection: isBlind ? 'row' : undefined,
                        overflow: 'hidden'
                    }}
                >
                    {isBlind && Array.from({ length: 18 }).map((_, i) => (
                        <div key={i} className="blind-slat-vertical" />
                    ))}
                </div>

                <div
                    className="horizontal-slider-frame-right"
                    style={{ width: `${100 - sliderPos}%` }}
                />

                {/* Icons */}
                {showIcons && (
                    <>
                        {/* Left Icon (Inside Fill usually) */}
                        {leftIcon && (
                            <div className="horizontal-slider-icon" style={getLeftIconStyle()}>
                                {leftIcon}
                            </div>
                        )}
                        
                        {/* Right Icon (Outside Fill usually) */}
                        {rightIcon && (
                            <div className="horizontal-slider-icon" style={{ ...getRightIconStyle(), left: 'auto', right: getRightIconStyle().right }}>
                                {rightIcon}
                            </div>
                        )}
                    </>
                )}

                {/* Handle */}
                <div
                    className="horizontal-slider-handle-container"
                    style={getHandleStyle()}
                >
                    {/* Rotate handle for Horizontal? Or keep dot? Default handle is round, so orientation doesn't matter. */}
                    <SliderHandle />
                </div>

            </div>

            {showValue && (
                <div className="horizontal-slider-value">
                    {displayValue}{unit}
                </div>
            )}
        </div>
    );
};

export default HorizontalSlider;
