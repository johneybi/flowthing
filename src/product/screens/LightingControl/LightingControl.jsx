import React, { useState } from 'react';
import styles from './LightingControl.module.css';
import TabBar from '../../../design-system/product/components/organisms/Navigation/TabBar/TabBar.jsx';
import dashboardBg from '../../../assets/images/dashboard_bg_mono.png';
import { NavArrowLeft, SystemShut } from 'iconoir-react';
import BinaryDeviceCard from '../../../design-system/product/components/organisms/Cards/BinaryDeviceCard/BinaryDeviceCard.jsx';
import AdaptiveLightSlider from '../../../design-system/product/components/molecules/Linear/AdaptiveLightSlider/AdaptiveLightSliderNew.jsx';
import Readout from '../../../design-system/product/components/molecules/Display/Readout/Readout.jsx';
import ColorTemperatureSlider from '../../../design-system/product/components/molecules/Linear/ColorTemperatureSlider/ColorTemperatureSlider.jsx';
import Chip from '../../../design-system/product/components/atoms/Chip/Chip.jsx';

import { getVisualColorFromTemp, dimRgb } from '../../../design-system/product/utils/light.js';

const LightingControl = ({ onNavigate }) => {
    const [navTab, setNavTab] = useState('devices');
    const [isLightOn, setIsLightOn] = useState(true);
    const [brightness, setBrightness] = useState(0);
    const [colorTemp, setColorTemp] = useState(4500);

    return (
        <div className={styles.page}>
            <div className={styles.backgroundLayer}>
                <img src={dashboardBg} alt="" className={styles.backgroundImage} />
                <div className={styles.colorOverlay} />
            </div>

            <div className={styles.content}>
                <div className={styles.header}>
                    <button className={styles.backButton} onClick={() => onNavigate && onNavigate('dashboard')}>
                        <NavArrowLeft width={24} height={24} />
                    </button>
                    <div className={styles.headerTitle}>
                        <span className={styles.headerSubtitle}>Living Room</span>
                        <span className={styles.headerMainTitle}>Main Light</span>
                    </div>
                </div>
                
                <div className={styles.cardRow}>
                    <BinaryDeviceCard 
                        status={isLightOn ? "On" : "Off"}
                        isOn={isLightOn}
                        onToggle={() => setIsLightOn(!isLightOn)}
                        icon={<SystemShut width={24} height={24} />}
                        style={{ width: '100%' }}
                        variant="minimal"
                    />
                </div>

                {/* Brightness Control Card */}
                <div className={`${styles.sliderCard} ${!isLightOn ? styles.controlsDisabled : ''}`}>
                    <div className={styles.readoutContainer}>
                        <span className={styles.readoutValue}>{Math.round(brightness)}%</span>
                        <span className={styles.readoutLabel}>Brightness</span>
                    </div>
                    
                    <div className={styles.sliderCenterColumn}>
                        <span className={styles.sliderLimitLabel}>Light</span>
                        <AdaptiveLightSlider 
                            value={brightness}
                            disabled={!isLightOn}
                            onChange={setBrightness}
                            height={340}
                            style={{ width: '140px' }}
                            activeColor={getVisualColorFromTemp(colorTemp)}
                            inactiveColor={dimRgb(getVisualColorFromTemp(colorTemp), 0.7)}
                        />
                        <span className={styles.sliderLimitLabel}>Dark</span>
                    </div>
                </div>

                {/* Secondary Controls: Color Temperature */}
                {/* Secondary Controls: Color Temperature */}
                <div className={`${styles.tempControlRow} ${!isLightOn ? styles.controlsDisabled : ''}`}>
                    <div className={styles.tempHeader}>
                        <span className={styles.sectionTitle}>Color Temperature</span>
                        <span className={styles.tempValue}>{colorTemp}K</span>
                    </div>
                    <ColorTemperatureSlider 
                        value={colorTemp}
                        disabled={!isLightOn}
                        onChange={setColorTemp}
                    />
                </div>

                {/* Secondary Controls: Mode Selection */}
                {/* Secondary Controls: Mode Selection */}
                <div className={`${styles.modeRow} ${!isLightOn ? styles.controlsDisabled : ''}`} style={{ marginBottom: 120 }}>
                    <span className={styles.sectionTitle}>Mode</span>
                    <div className={styles.chipGroup}>
                        <Chip 
                            label="Relax" 
                            variant="translucent"
                            active={colorTemp === 3000}
                            onClick={() => setColorTemp(3000)} 
                        />
                        <Chip 
                            label="Reading" 
                            variant="translucent"
                            active={colorTemp === 4200}
                            onClick={() => setColorTemp(4200)} 
                        />
                        <Chip 
                            label="Activity" 
                            variant="translucent"
                            active={colorTemp === 6000}
                            onClick={() => setColorTemp(6000)} 
                        />
                    </div>
                </div>
                
                <TabBar activeTab={navTab} onTabChange={setNavTab} />
            </div>
        </div>
    );
};

export default LightingControl;
