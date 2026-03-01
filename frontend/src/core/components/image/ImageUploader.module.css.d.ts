declare namespace ImageUploaderModuleCssNamespace {
  export interface IImageUploaderModuleCss {
    container: string;
    dropZone: string;
    progressIndicator: string;
    uploadIcon: string;
    errorAlert: string;
    fileTypesCaption: string;
    selectButton: string;
  }
}

declare const ImageUploaderModuleCssModule: ImageUploaderModuleCssNamespace.IImageUploaderModuleCss;

export = ImageUploaderModuleCssModule; 