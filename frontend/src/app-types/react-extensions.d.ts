declare namespace React {
  interface InputHTMLAttributes<T> extends HTMLAttributes<T> {
    // Add webkitdirectory attribute to the InputHTMLAttributes interface
    webkitdirectory?: string;
    // Add directory attribute just in case (though less common)
    directory?: string;
  }
}