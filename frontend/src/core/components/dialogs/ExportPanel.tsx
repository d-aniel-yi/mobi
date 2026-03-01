import React, { useState, useEffect } from 'react';
import { Dialog, DialogTitle, DialogContent, DialogActions, Button, Typography, Box, Checkbox, FormControlLabel, Paper, IconButton, Grid, CircularProgress, Alert, Tabs, Tab, TextField, Slider, RadioGroup, Radio } from '@mui/material';
import { useAppDispatch, useAppSelector } from '@core/hooks/redux';
import { fetchAllImages } from '@core/store/slices/imageListSlice';
import { useFileExplorerTree, TreeNode } from '@core/hooks/useFileExplorerTree';
import { FixedSizeList, ListChildComponentProps } from 'react-window';
import AutoSizer from 'react-virtualized-auto-sizer';
import { Folder as FolderIcon, FolderOpen as FolderOpenIcon, Image as ImageIcon, ChevronRight as ChevronRightIcon, ExpandMore as ExpandMoreIcon } from '@mui/icons-material';
import { apiPost } from '@services/api';
import { AxiosResponse } from 'axios';
import { fetchLabelClasses } from '@core/store/slices/labelClassSlice';
import { LabelClass } from '@app-types/measurement';

interface ExportPanelProps {
  open: boolean;
  onClose: () => void;
}

const ExportPanel: React.FC<ExportPanelProps> = ({ open, onClose }) => {
  const dispatch = useAppDispatch();
  const { images } = useAppSelector(state => state.imageList);
  const { labelClasses, status: labelClassStatus } = useAppSelector(state => state.labelClasses);
  const { currentImage } = useAppSelector(state => state.currentImage);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportExpandedFolders, setExportExpandedFolders] = useState<Set<string>>(new Set());
  const [currentTab, setCurrentTab] = useState('measurements');
  const [measurementOptions, setMeasurementOptions] = useState({
    rawImages: true,
    svgOverlays: true,
    figureContours: false,
    measurementSummary: true,
  });
  const [labelingOptions, setLabelingOptions] = useState({
    useCase: 'detection' as 'detection' | 'segmentation',
    format: 'yolo' as 'yolo' | 'coco' | 'pascal_voc' | 'yolo_seg' | 'coco_seg' | 'voc_seg' | 'sam',
    selectedClassIds: new Set<string>(),
    imageFormat: 'original' as 'original' | 'png' | 'jpeg',
  });
  const [splitRatios, setSplitRatios] = useState<[number, number]>([70, 90]);

  const {
    flattenedData,
    handleFolderToggle,
    expandedFolders,
  } = useFileExplorerTree(
    images || [],
    '',
    exportExpandedFolders,
    setExportExpandedFolders,
    currentImage?.id,
  );

  useEffect(() => {
    if (open) {
      dispatch(fetchAllImages());
      dispatch(fetchLabelClasses());
      setSelectedIds(new Set());
      setMeasurementOptions({ rawImages: true, svgOverlays: true, figureContours: false, measurementSummary: true });
      setLabelingOptions({ useCase: 'detection', format: 'yolo', selectedClassIds: new Set<string>(), imageFormat: 'original' });
      setSplitRatios([70, 90]);
      setIsExporting(false);
      setExportError(null);
      setCurrentTab('measurements');
    }
  }, [open, dispatch]);

  const handleTabChange = (event: React.SyntheticEvent, newValue: string) => {
    setCurrentTab(newValue);
    setExportError(null);
  };

  const handleExport = async () => {
    setIsExporting(true);
    setExportError(null);

    let payload: any;
    let url: string;

    if (currentTab === 'measurements') {
      url = '/api/export/package';
      payload = {
        selected_ids: Array.from(selectedIds),
        options: measurementOptions,
      };
    } else {
      url = '/api/export/labels';
      const train = splitRatios[0];
      const val = splitRatios[1] - splitRatios[0];
      const test = 100 - splitRatios[1];
      payload = {
        selected_ids: Array.from(selectedIds),
        export_format: labelingOptions.format,
        label_class_ids: Array.from(labelingOptions.selectedClassIds),
        split_ratios: { train, val, test },
        image_format: labelingOptions.imageFormat,
      };
    }

    try {
      const response = await apiPost(url, payload, { responseType: 'blob' });

      if (response.success && response.data) {
        const axiosResponse = response.data as any as AxiosResponse;
        const blob = new Blob([axiosResponse.data], { type: 'application/zip' });
        
        let downloadFilename = 'export.zip';
        const disposition = axiosResponse.headers['content-disposition'];
        if (disposition?.includes('attachment')) {
            const filenameMatch = /filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/.exec(disposition);
            if (filenameMatch?.[1]) {
                downloadFilename = filenameMatch[1].replace(/['"]/g, '');
            }
        }
        
        const downloadUrl = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = downloadUrl;
        link.download = downloadFilename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(downloadUrl);
        onClose();
      } else {
        let errorMessage = 'An unknown error occurred during export.';
        if (typeof response.error === 'string') {
            errorMessage = response.error;
        } else if (response.error && (response.error as any).detail) {
            const errorDetails = (response.error as any).detail;
            if (Array.isArray(errorDetails)) {
                errorMessage = errorDetails.map(e => `${e.loc.join(' -> ')}: ${e.msg}`).join('; ');
            } else {
                errorMessage = "Validation error. Please check your inputs."
            }
        }
        setExportError(errorMessage);
      }
    } catch (err: any) {
        console.error("Export failed:", err);
        setExportError(err.message || 'A network error occurred.');
    } finally {
      setIsExporting(false);
    }
  };
  
  const handleMeasurementOptionChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setMeasurementOptions({ ...measurementOptions, [event.target.name]: event.target.checked });
  };

  const handleLabelClassSelectionChange = (classId: string) => {
    setLabelingOptions(prev => {
      const newSelection = new Set(prev.selectedClassIds);
      newSelection.has(classId) ? newSelection.delete(classId) : newSelection.add(classId);
      return { ...prev, selectedClassIds: newSelection };
    });
  };

  const handleImageFormatChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setLabelingOptions(prev => ({ ...prev, imageFormat: event.target.value as any }));
  };

  const handleUseCaseChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const newUseCase = event.target.value as 'detection' | 'segmentation';
    setLabelingOptions(prev => {
      // pick default format for use case
      const defaultFormat = newUseCase === 'detection' ? 'yolo' : 'yolo_seg';
      const validFormats = newUseCase === 'detection'
        ? new Set(['yolo', 'coco', 'pascal_voc'])
        : new Set(['yolo_seg', 'coco_seg', 'voc_seg', 'sam']);
      const nextFormat = validFormats.has(prev.format) ? prev.format : (defaultFormat as any);
      return { ...prev, useCase: newUseCase, format: nextFormat };
    });
  };

  const handleExportFormatChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setLabelingOptions(prev => ({ ...prev, format: event.target.value as any }));
  };

  const handleToggleSelection = (nodeId: string, node: TreeNode) => {
    setSelectedIds(prev => {
      const newSelection = new Set(prev);
      const descendants = new Set<string>();
      const collectDescendants = (n: TreeNode) => {
        descendants.add(n.id);
        n.children?.forEach(collectDescendants);
      };
      collectDescendants(node);
      
      const allSelected = Array.from(descendants).every(id => newSelection.has(id));
      descendants.forEach(id => allSelected ? newSelection.delete(id) : newSelection.add(id));
      return newSelection;
    });
  };

  const getCheckedState = (node: TreeNode, selection: Set<string>): 'checked' | 'indeterminate' | 'unchecked' => {
      const descendants = new Set<string>();
      const collectDescendants = (n: TreeNode) => {
          descendants.add(n.id);
          n.children?.forEach(collectDescendants);
      }
      collectDescendants(node);
      const selectedCount = Array.from(descendants).filter(id => selection.has(id)).length;
      if (selectedCount === 0) return 'unchecked';
      if (selectedCount === descendants.size) return 'checked';
      return 'indeterminate';
  };

  const renderRow = ({ index, style }: ListChildComponentProps) => {
    const item = flattenedData[index];
    if (!item) return null;
    const { node, depth } = item;
    const isExpanded = expandedFolders.has(node.id);
    const checkedState = getCheckedState(node, selectedIds);

    return (
      <Box
        style={style}
        sx={{ display: 'flex', alignItems: 'center', pl: depth * 1.2, userSelect: 'none', fontSize: '0.75rem', lineHeight: 1 }}
      >
        {node.type === 'folder' && (
          <IconButton size="small" onClick={() => handleFolderToggle(node.id)} sx={{ mr: 0.5 }}>
            {isExpanded ? <ExpandMoreIcon fontSize="inherit" /> : <ChevronRightIcon fontSize="inherit" />}
          </IconButton>
        )}
        <Checkbox
          size="small"
          edge="start"
          checked={checkedState === 'checked'}
          indeterminate={checkedState === 'indeterminate'}
          onChange={() => handleToggleSelection(node.id, node)}
          sx={{ ml: node.type !== 'folder' ? 2 : 0, p: 0.2 }}
        />
        {isExpanded ? (
          <FolderOpenIcon sx={{ mr: 0.5 }} fontSize="inherit" />
        ) : node.type === 'folder' ? (
          <FolderIcon sx={{ mr: 0.5 }} fontSize="inherit" />
        ) : (
          <ImageIcon sx={{ mr: 0.5 }} fontSize="inherit" />
        )}
        <Typography sx={{ flexGrow: 1, fontSize: '0.75rem' }} noWrap>
          {node.name}
        </Typography>
      </Box>
    );
  };
  
  const isExportDisabled = isExporting || selectedIds.size === 0 || 
    (currentTab === 'measurements' && Object.values(measurementOptions).every(v => !v)) ||
    (currentTab === 'labeling' && labelingOptions.selectedClassIds.size === 0);

  const trainPercentage = splitRatios[0];
  const valPercentage = splitRatios[1] - splitRatios[0];
  const testPercentage = 100 - splitRatios[1];

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth PaperProps={{ sx: { height: '80vh', maxHeight: '800px' } }}>
      <DialogTitle>Export Data</DialogTitle>
      <DialogContent dividers sx={{ p: 0, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <Box sx={{ overflow: 'hidden', display: 'flex', flexDirection: 'column', flexShrink: 0 }}>
            <Typography variant="subtitle2" sx={{ p: 2, pb: 1 }}>Select items to export:</Typography>
            <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 1, mx: 2, mb: 2, overflow: 'hidden', height: 260 }}>
                <AutoSizer>
                    {({ height, width }: { height: number; width: number }) => (
                      <FixedSizeList
                        height={height}
                        width={width}
                        itemSize={28}
                        itemCount={flattenedData.length}
                        overscanCount={10}
                      >
                        {renderRow}
                      </FixedSizeList>
                    )}
                </AutoSizer>
            </Box>
        </Box>
        <Paper sx={{ p: 2, borderTop: 1, borderColor: 'divider', display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0 }} elevation={0}>
            <Tabs value={currentTab} onChange={handleTabChange} indicatorColor="primary" textColor="primary" variant="fullWidth">
                <Tab label="Measurements Export" value="measurements" />
                <Tab label="Labeling Dataset" value="labeling" />
            </Tabs>
            {exportError && <Alert severity="error" sx={{ mt: 2 }}>{exportError}</Alert>}
            <Box sx={{ flexGrow: 1, overflowY: 'auto', pt: 2 }}>
              {currentTab === 'measurements' && (
                  <Box>
                      <Typography variant="subtitle2" gutterBottom>Export Options</Typography>
                      <Grid container spacing={1}>
                        {Object.entries(measurementOptions).map(([key, value]) => (
                          <Grid item xs={6} sm={3} key={key}>
                            <FormControlLabel control={<Checkbox checked={value} onChange={handleMeasurementOptionChange} name={key} />} label={key.replace(/([A-Z])/g, ' $1').trim()} sx={{ '& .MuiTypography-root': { fontSize: '0.875rem' } }} />
                          </Grid>
                        ))}
                      </Grid>
                  </Box>
              )}

              {currentTab === 'labeling' && (
                  <Box sx={{ fontSize: '0.8rem', '& .MuiFormControlLabel-label': { fontSize: '0.8rem' }, '& .MuiTypography-root': { fontSize: '0.8rem' } }}>
                      <Grid container spacing={1}>
                          {/* Left: Label Classes (half width) */}
                          <Grid item xs={12} md={4}>
                              <Typography variant="subtitle2" gutterBottom sx={{ fontWeight: 600, fontSize: '0.9rem' }}>
                                  Select Label Classes
                              </Typography>
                              <Box sx={{ display: 'flex', justifyContent: 'flex-start', gap: 1, mb: 1 }}>
                                  <Button size="small" variant="outlined" onClick={() => setLabelingOptions(prev => ({ ...prev, selectedClassIds: new Set(labelClasses.map((c: LabelClass) => c.id)) }))}>
                                      Select All
                                  </Button>
                                  <Button size="small" variant="text" onClick={() => setLabelingOptions(prev => ({ ...prev, selectedClassIds: new Set<string>() }))}>
                                      Clear
                                  </Button>
                              </Box>
                              <Paper variant="outlined" sx={{ p: 1, height: 176, overflowY: 'auto' }}>
                                  <Grid container spacing={0}>
                                      {labelClassStatus === 'loading' && (
                                          <Typography sx={{ p: 1 }}>Loading classes...</Typography>
                                      )}
                                      {labelClassStatus === 'succeeded' && labelClasses && labelClasses.map((cls: LabelClass) => (
                                          <Grid item xs={6} key={cls.id}>
                                              <FormControlLabel 
                                                  control={
                                                      <Checkbox 
                                                          checked={labelingOptions.selectedClassIds.has(cls.id)}
                                                          onChange={() => handleLabelClassSelectionChange(cls.id)}
                                                          size="small"
                                                      />
                                                  } 
                                                  label={cls.name}
                                                  sx={{ 
                                                      '& .MuiTypography-root': { fontSize: '0.75rem' },
                                                      m: 0,
                                                      py: 0.1
                                                  }} 
                                              />
                                          </Grid>
                                      ))}
                                  </Grid>
                              </Paper>
                          </Grid>

                          {/* Right: Options (three columns) */}
                          <Grid item xs={12} md={8}>
                              <Grid container spacing={1}>
                                  <Grid item xs={12} sm={4}>
                                      <Typography variant="subtitle2" gutterBottom sx={{ fontWeight: 600, fontSize: '0.9rem' }}>
                                          Use Case
                                      </Typography>
                                      <RadioGroup value={labelingOptions.useCase} onChange={handleUseCaseChange}>
                                          <FormControlLabel value="detection" control={<Radio size="small" />} label="Detection" sx={{ m: 0, py: 0.1 }} />
                                          <FormControlLabel value="segmentation" control={<Radio size="small" />} label="Segmentation" sx={{ m: 0, py: 0.1 }} />
                                      </RadioGroup>
                                  </Grid>
                                  <Grid item xs={12} sm={4}>
                                      <Typography variant="subtitle2" gutterBottom sx={{ fontWeight: 600, fontSize: '0.9rem' }}>
                                          Export Format
                                      </Typography>
                                      {labelingOptions.useCase === 'detection' ? (
                                          <RadioGroup value={labelingOptions.format} onChange={handleExportFormatChange}>
                                              <FormControlLabel value="yolo" control={<Radio size="small" />} label="YOLO" sx={{ m: 0, py: 0.1 }} />
                                              <FormControlLabel value="coco" control={<Radio size="small" />} label="COCO" sx={{ m: 0, py: 0.1 }} />
                                              <FormControlLabel value="pascal_voc" control={<Radio size="small" />} label="Pascal VOC" sx={{ m: 0, py: 0.1 }} />
                                          </RadioGroup>
                                      ) : (
                                          <RadioGroup value={labelingOptions.format} onChange={handleExportFormatChange}>
                                              <FormControlLabel value="yolo_seg" control={<Radio size="small" />} label="YOLO Seg" sx={{ m: 0, py: 0.1 }} />
                                              <FormControlLabel value="coco_seg" control={<Radio size="small" />} label="COCO Seg" sx={{ m: 0, py: 0.1 }} />
                                              <FormControlLabel value="voc_seg" control={<Radio size="small" />} label="VOC Seg (Masks)" sx={{ m: 0, py: 0.1 }} />
                                              <FormControlLabel value="sam" control={<Radio size="small" />} label="SAM Labels" sx={{ m: 0, py: 0.1 }} />
                                          </RadioGroup>
                                      )}
                                  </Grid>
                                  <Grid item xs={12} sm={4}>
                                      <Typography variant="subtitle2" gutterBottom sx={{ fontWeight: 600, fontSize: '0.9rem' }}>
                                          Image Format
                                      </Typography>
                                      <RadioGroup value={labelingOptions.imageFormat} onChange={handleImageFormatChange}>
                                          <FormControlLabel value="original" control={<Radio size="small" />} label="Original" sx={{ m: 0, py: 0.1 }} />
                                          <FormControlLabel value="png" control={<Radio size="small" />} label="PNG" sx={{ m: 0, py: 0.1 }} />
                                          <FormControlLabel value="jpeg" control={<Radio size="small" />} label="JPEG" sx={{ m: 0, py: 0.1 }} />
                                      </RadioGroup>
                                  </Grid>

                                  <Grid item xs={12}>
                                      <Typography variant="subtitle2" gutterBottom sx={{ fontWeight: 600, fontSize: '0.9rem' }} id="split-slider-label">
                                          Dataset Split (Train/Val/Test)
                                      </Typography>
                                      <Box sx={{ px: 1 }}>
                                          <Slider 
                                              value={splitRatios} 
                                              onChange={(_, v) => setSplitRatios(v as [number, number])} 
                                              valueLabelDisplay="auto" 
                                              getAriaValueText={v => `${v}%`} 
                                              disableSwap 
                                          />
                                      </Box>
                                      <Box sx={{ display: 'flex', justifyContent: 'space-between', px: 1, mt: -1 }}>
                                          <Typography variant="caption">Train: {trainPercentage}%</Typography>
                                          <Typography variant="caption">Val: {valPercentage}%</Typography>
                                          <Typography variant="caption">Test: {testPercentage}%</Typography>
                                      </Box>
                                  </Grid>
                              </Grid>
                          </Grid>
                      </Grid>
                  </Box>
              )}
            </Box>
        </Paper>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={isExporting}>Cancel</Button>
        <Button onClick={handleExport} variant="contained" disabled={isExportDisabled} startIcon={isExporting ? <CircularProgress size={20} color="inherit" /> : null}>
          {isExporting ? 'Exporting...' : `Export (${selectedIds.size} items)`}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default ExportPanel;
