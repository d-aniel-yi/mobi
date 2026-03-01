declare namespace LayoutModuleCssNamespace {
  export interface ILayoutModuleCss {
    container: string;
    mainContent: string;
  }
}

declare const LayoutModuleCssModule: LayoutModuleCssNamespace.ILayoutModuleCss;

export = LayoutModuleCssModule; 