declare namespace ThumbnailGalleryModuleCssNamespace {
  export interface IThumbnailGalleryModuleCss {
    thumbnailCell: string;
    thumbnailPaper: string;
    thumbnailCard: string;
    thumbnailAction: string;
    thumbnailImage: string;
    loaderContainer: string;
    loaderText: string;
    errorContainer: string;
    emptyContainer: string;
    galleryContainer: string;
  }
}

declare const ThumbnailGalleryModuleCssModule: ThumbnailGalleryModuleCssNamespace.IThumbnailGalleryModuleCss;

export = ThumbnailGalleryModuleCssModule; 