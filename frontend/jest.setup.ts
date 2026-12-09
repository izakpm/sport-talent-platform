import "@testing-library/jest-dom";

// Deployment tests run in Node; only browser tests need the dialog shim.
if (typeof HTMLDialogElement !== "undefined") {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
}

if (typeof window !== "undefined") {
 HTMLElement.prototype.scrollIntoView = jest.fn();
 Object.defineProperty(window,"matchMedia",{writable:true,value:jest.fn().mockImplementation(query=>({matches:false,media:query,onchange:null,addListener:jest.fn(),removeListener:jest.fn(),addEventListener:jest.fn(),removeEventListener:jest.fn(),dispatchEvent:jest.fn()}))});
 global.ResizeObserver = class { observe(){} unobserve(){} disconnect(){} };
}
