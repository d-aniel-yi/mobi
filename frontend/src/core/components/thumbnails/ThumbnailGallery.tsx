import React, { useMemo } from 'react';
import { Box, Grid, Paper, Typography, CircularProgress, Card, CardMedia, CardActionArea, Tooltip, Badge, useTheme } from '@mui/material';
import FolderIcon from '@mui/icons-material/Folder'; // Import Folder icon
import StraightenIcon from '@mui/icons-material/Straighten'; // Import Ruler icon
import { FixedSizeGrid } from 'react-window';
import AutoSizer from 'react-virtualized-auto-sizer';
import { useAppSelector, useAppDispatch } from '@core/hooks/redux';
import { 
    // Use renamed thunk/state fields
    setSelectedFolder, // Need this for navigating into folders
    clearFolderSelection,
    // Type guards are useful here
    isImageItem, 
    isFolderItem,
    FolderItem, // Import FolderItem type if needed
    fetchFolderItems
} from '@core/store/slices/imageListSlice'; 
import { 
    setCurrentImage, 
    fetchMeasurementsForImage 
} from '@core/store/slices/currentImageSlice';
import { fetchFolderMeasurements } from '@core/store/slices/folderMeasurementSlice'; 
import { ImageMetadata } from '@app-types/image'; // Still need ImageMetadata type
import { API_BASE_URL } from '@services/api';
import styles from './ThumbnailGallery.module.css';

const THUMBNAIL_SIZE = 300;
const PADDING = 16;

interface CellProps {
  columnIndex: number;
  rowIndex: number;
  style: React.CSSProperties;
  data: {
    columnCount: number;
    items: Array<ImageMetadata | FolderItem>; // Use combined item list
    handleImageClick: (image: ImageMetadata) => void;
    handleFolderClick: (folder: FolderItem) => void;
    imageMeasurementCounts: { [imageId: string]: number }; // Add this
  };
}

const ItemCell: React.FC<CellProps> = ({ // Renamed from ThumbnailCell
  columnIndex,
  rowIndex,
  style,
  data
}) => {
  const { columnCount, items, handleImageClick, handleFolderClick, imageMeasurementCounts } = data;
  const index = rowIndex * columnCount + columnIndex;
  if (index >= items.length) {
    return null; // No item for this cell
  }
  const item = items[index];
  const theme = useTheme();

  // --- Render "Up One Level" pseudo-folder ---
  if ((item as any)?.id === '__UP_ONE_LEVEL__') {
    return (
      <Box style={style} className={styles.thumbnailCell}>
        <Tooltip title="Up one level" arrow>
          <Card className={styles.thumbnailCard}>
            <CardActionArea
              onClick={() => handleFolderClick(item as any)}
              className={styles.thumbnailAction}
              sx={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', height: '100%' }}
            >
              {/* Using FolderIcon rotated to signify up navigation */}
              <FolderIcon sx={{ fontSize: 60, color: '#545454', transform: 'rotate(90deg)' }} />
              <Typography
                variant="caption"
                align="center"
                sx={{ mt: 1, wordBreak: 'break-word', p: 1, color: theme.palette.mode === 'dark' ? '#E0E0E0' : '#424242' }}
              >
                Up One Level
              </Typography>
            </CardActionArea>
          </Card>
        </Tooltip>
      </Box>
    );
  }

  // --- Render Folder --- 
  if (isFolderItem(item)) {
    return <Box style={style} className={styles.thumbnailCell}> 
              <Tooltip title={item.name} arrow>
                  <Card className={styles.thumbnailCard}>
                      <CardActionArea 
                        onClick={() => handleFolderClick(item)} 
                        className={styles.thumbnailAction} 
                        sx={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', height: '100%' }}
                      >
                          <FolderIcon sx={{ fontSize: 60, color: '#757575' /* Grey icon */ }} />
                          <Typography 
                            variant="caption" 
                            align="center" 
                            sx={{ mt: 1, wordBreak: 'break-word', p: 1, color: theme.palette.mode === 'dark' ? '#E0E0E0' : '#424242' }}
                          >
                            {item.name}
                          </Typography>
                      </CardActionArea>
                  </Card>
              </Tooltip>
          </Box>;
  }

  // --- Render Image --- 
  if (isImageItem(item)) {
     // Basic error handling for missing thumbnail path
    if (!item.thumbnail_path) {
        console.warn(`Thumbnail path missing for image index ${index}`);
        return <Box style={style} className={styles.thumbnailCell}>
                    <Paper className={styles.thumbnailPaper}>
                        <Typography variant="caption" color="error">Missing Thumb</Typography>
                    </Paper>
                </Box>;
    }

    // Construct Full URL
    const relativePath = item.thumbnail_path.startsWith('/') ? item.thumbnail_path : `/${item.thumbnail_path}`;
    const baseUrl = API_BASE_URL.endsWith('/') ? API_BASE_URL.slice(0, -1) : API_BASE_URL;
    const fullThumbnailUrl = `${baseUrl}${relativePath}`;
    const measurementCount = imageMeasurementCounts[item.id] || 0; // Get measurement count

    return <Box style={style} className={styles.thumbnailCell}> 
              <Tooltip title={item.original_filename} arrow>
                  <Card className={styles.thumbnailCard}>
                      <CardActionArea onClick={() => handleImageClick(item)} className={styles.thumbnailAction} sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', width: '100%', height: '100%' }}>
                          {/* Absolutely positioned measurement badge at the bottom left */}
                          <Badge 
                            badgeContent={
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                    <StraightenIcon sx={{ fontSize: '1rem' }} />
                                    {measurementCount}
                                </Box>
                            } 
                            color="primary"
                            anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
                            invisible={measurementCount === 0}
                            overlap="rectangular"
                            sx={{
                              position: 'absolute',
                              left: 28,
                              bottom: 20,
                              zIndex: 2,
                              '& .MuiBadge-badge': { 
                                borderRadius: '8px', 
                                padding: '4px 8px', 
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                height: 'auto',
                                minWidth: 'auto',
                              }
                            }}
                          >
                            <Box /> {/* Empty box as Badge child, since image is not wrapped here */}
                          </Badge>
                          {/* Centered image */}
                          <CardMedia 
                            component="img" 
                            image={fullThumbnailUrl} 
                            alt={item.original_filename} 
                            className={styles.thumbnailImage} 
                            sx={{ objectFit: 'contain', maxWidth: '100%', maxHeight: '100%', display: 'block' }}
                          />
                          {/* Absolutely positioned filename overlay at the bottom */}
                          <Box
                            sx={{
                              position: 'absolute',
                              bottom: 0,
                              left: 0,
                              width: '100%',
                              background: 'rgba(17, 17, 17, 0.8)', // Tuxedo black with opacity
                              color: '#F8F8F8',
                              padding: '4px 6px',
                              fontSize: '0.75rem',
                              textAlign: 'center',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              borderRadius: '0 0 4px 4px',
                              boxShadow: 1,
                              zIndex: 2,
                              pointerEvents: 'none',
                            }}
                            title={item.original_filename}
                          >
                            {item.original_filename}
                          </Box>
                      </CardActionArea>
                  </Card>
              </Tooltip>
          </Box>;
  }

  // Fallback for unknown item type
  console.warn(`Unknown item type at index ${index}:`, item);
  return null;
};

const ThumbnailGallery: React.FC = () => {
  const dispatch = useAppDispatch();
  
  // Use renamed state fields - Cast state to any as workaround for outdated type import
  const folderItems = useAppSelector(state => (state.imageList as any).folderItems as Array<ImageMetadata | FolderItem>); 
  const folderMeasurementsData = useAppSelector(state => state.folderMeasurement.folderMeasurements); // Add this selector
  const isFetchingItems = useAppSelector(state => (state.imageList as any).isFetchingFolderItems as boolean); 
  const fetchItemsError = useAppSelector(state => (state.imageList as any).fetchFolderItemsError as string | null); 
  const selectedFolderPath = useAppSelector(state => state.imageList.selectedFolder);

  const imageMeasurementCounts = useMemo(() => {
    const counts: { [imageId: string]: number } = {};
    if (folderMeasurementsData && folderMeasurementsData.rows && folderMeasurementsData.columns) {
        for (const row of folderMeasurementsData.rows) {
            let count = 0;
            for (const colName of folderMeasurementsData.columns) {
                // Check if the column (measurement type) exists in the row and has a meaningful value
                if (row[colName] !== null && row[colName] !== undefined) {
                    count++;
                }
            }
            counts[row.imageId] = count;
        }
    }
    return counts;
  }, [folderMeasurementsData]);

  // Click handler for images (navigates to image view)
  const handleImageClick = (image: ImageMetadata) => {
    console.log('[ThumbnailGallery] Clicked image:', image);
    dispatch(clearFolderSelection()); // Deselect folder when selecting an image
    dispatch(setCurrentImage(image));
    dispatch(fetchMeasurementsForImage(image.id))
      .catch(err => {
          console.error('[ThumbnailGallery] Error fetching measurements:', err);
      });
  };

  // Click handler for folders (navigates into the folder)
  const handleFolderClick = (folder: FolderItem) => {
      console.log('[ThumbnailGallery] Clicked folder:', folder);
      const folderPath = folder.path;

      // Navigate to parent (root) if path is empty
      if (!folderPath) {
        dispatch(clearFolderSelection());
        return;
      }

      // Otherwise navigate into the folder
      dispatch(setSelectedFolder(folderPath));

      // --- Mirror logic from FileExplorerPanel ---
      dispatch(fetchFolderItems(folderPath))
        .unwrap()
        .then(() => {
          console.log(`[ThumbnailGallery -> handleFolderClick] Folder items fetched for ${folderPath}, now fetching measurements.`);
          dispatch(fetchFolderMeasurements(folderPath));
        })
        .catch((error) => {
          console.error(`[ThumbnailGallery -> handleFolderClick] Error fetching folder items for ${folderPath}, measurements might not be fetched:`, error);
        });
  };

  // --- Build list of items with optional "Up One Level" at index 0 ---
  const displayItems = useMemo(() => {
    if (!selectedFolderPath) return folderItems;
    const parentPath = selectedFolderPath.includes('/') ? selectedFolderPath.substring(0, selectedFolderPath.lastIndexOf('/')) : '';
    const upItem: FolderItem = {
      type: 'folder',
      id: '__UP_ONE_LEVEL__',
      name: '..',
      path: parentPath,
    };
    return [upItem, ...folderItems];
  }, [folderItems, selectedFolderPath]);

  // Use the specific loading state for folder items
  if (isFetchingItems) {
    return <Box className={styles.loaderContainer}>
                <CircularProgress />
                <Typography className={styles.loaderText}>Loading Items...</Typography> 
            </Box>;
  }

  // Use the specific error state for folder items
  if (fetchItemsError) {
    return <Box className={styles.errorContainer}>
                <Typography color="error">Error loading items: {fetchItemsError}</Typography>
            </Box>;
  }

  if (!folderItems || folderItems.length === 0) {
    return <Box className={styles.emptyContainer}>
                 <Typography color="text.secondary">
                    {selectedFolderPath ? `Folder '${selectedFolderPath.split('/').pop() || selectedFolderPath}' is empty.` : 'No items found at the root level.'}
                </Typography>
            </Box>;
  }

  return <Box className={styles.galleryContainer}>
            <AutoSizer>
                {({ height, width }: { height: number; width: number }) => {
                    const columnCount = Math.max(1, Math.floor(width / (THUMBNAIL_SIZE + PADDING)));
                    const rowCount = Math.ceil(displayItems.length / columnCount); 
                    return <FixedSizeGrid 
                        columnCount={columnCount} 
                        columnWidth={THUMBNAIL_SIZE + PADDING} 
                        height={height} 
                        rowCount={rowCount} 
                        rowHeight={THUMBNAIL_SIZE + PADDING} 
                        width={width} 
                        itemData={{
                            columnCount,
                            items: displayItems, 
                            handleImageClick,
                            handleFolderClick,
                            imageMeasurementCounts // Pass the counts
                        }}
                        >
                        {ItemCell} 
                    </FixedSizeGrid>;
                }}
            </AutoSizer>
        </Box>;
};

export default ThumbnailGallery;