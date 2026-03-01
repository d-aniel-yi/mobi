import React, { useState } from 'react';
import { Box, Paper, Collapse, Tabs, Tab, Typography, IconButton } from '@mui/material';
import { MeasurementsTabContent } from '@core/components/measurements';
import { TasksTabContent } from '@core/components/tasks';
import { ResultsTabContent } from '@core/components/results';
import FolderMeasurementsTable from '@core/components/measurements/FolderMeasurementsTable';
import { useAppSelector } from '@core/hooks/redux';
import styles from '@core/components/layout/ContentPanel.module.css';

interface ContentPanelProps {
  // Optional props accepted from BottomBar
  expanded?: boolean;
  activeTab?: number;
  canvasRect?: { left: number; width: number };
  contentHeight?: number;
}

const ContentPanel: React.FC<ContentPanelProps> = (/*props*/) => {
  // const { panelTitle, onClose } = props;
  const [activeTab, setActiveTab] = useState(0);
  const isFolderSelected = useAppSelector(state => state.imageList.isFolderSelected);

  const handleTabChange = (event: React.SyntheticEvent, newValue: number) => {
    setActiveTab(newValue);
  };

  const firstTabContent = isFolderSelected ? <FolderMeasurementsTable /> : <MeasurementsTabContent />;

  return (
    <Paper 
      elevation={0}
      square 
      className={styles.contentPanel}
      sx={{ 
        height: '100%',
        width: '100%',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column'
        // p: 0 // Ensure no padding here if content below handles it
      }}
    >
      {/* The entire custom header <Box> that was previously here is GONE. */}

      <Box sx={{ borderBottom: 1, borderColor: 'divider', flexShrink: 0 }}>
        <Tabs value={activeTab} onChange={handleTabChange} aria-label="Output panel tabs" variant="fullWidth">
          <Tab label={isFolderSelected ? "Folder Measurements" : "Image Measurements"} id="output-tab-0" aria-controls="output-tabpanel-0" />
          <Tab label="Tasks" id="output-tab-1" aria-controls="output-tabpanel-1" />
          <Tab label="Details" id="output-tab-2" aria-controls="output-tabpanel-2" />
        </Tabs>
      </Box>

      <Box sx={{ flexGrow: 1, overflowY: 'auto', p: (activeTab === 0 && !isFolderSelected) ? 1 : 0 }}>
        {activeTab === 0 && (
          <Box role="tabpanel" hidden={activeTab !== 0} id="output-tabpanel-0" aria-labelledby="output-tab-0" sx={{height: '100%'}}>
            {firstTabContent}
          </Box>
        )}
        {activeTab === 1 && (
          <Box role="tabpanel" hidden={activeTab !== 1} id="output-tabpanel-1" aria-labelledby="output-tab-1" sx={{height: '100%'}}>
            <TasksTabContent />
          </Box>
        )}
        {activeTab === 2 && (
          <Box role="tabpanel" hidden={activeTab !== 2} id="output-tabpanel-2" aria-labelledby="output-tab-2" sx={{height: '100%'}}>
            <ResultsTabContent />
          </Box>
        )}
      </Box>
    </Paper>
  );
};

export default ContentPanel;