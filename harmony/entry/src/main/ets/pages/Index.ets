import { photoAccessHelper } from '@kit.MediaLibraryKit'
import { webview } from '@kit.ArkWeb'
import { common } from '@kit.AbilityKit'

@Entry
@Component
struct Index {
  controller: webview.WebviewController = new webview.WebviewController()

  onBackPress(): boolean {
    this.controller.runJavaScript('window.mealBack && window.mealBack()').then((result: string) => {
      if (result !== 'true') {
        const context = this.getUIContext().getHostContext() as common.UIAbilityContext
        context.terminateSelf()
      }
    })
    return true
  }

  build() {
    Column() {
      Web({ src: $rawfile('site/index.html'), controller: this.controller })
        .javaScriptAccess(true)
        .domStorageAccess(true)
        .onShowFileSelector((event: OnShowFileSelectorEvent) => {
          const picker = new photoAccessHelper.PhotoViewPicker()
          const options = new photoAccessHelper.PhotoSelectOptions()
          options.MIMEType = photoAccessHelper.PhotoViewMIMETypes.IMAGE_TYPE
          options.maxSelectNumber = 1
          picker.select(options).then((result: photoAccessHelper.PhotoSelectResult) => {
            event.result.handleFileList(result.photoUris)
          }).catch(() => { event.result.handleFileList([]) })
          return true
        })
        .onOverrideUrlLoading((request: WebResourceRequest) => {
          if (!request.isMainFrame()) { return false }
          const url = request.getRequestUrl()
          if (/^http:\/\/(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.|127\.0\.0\.1|localhost)[^/]*:4173(?:\/|$)/.test(url)) { return false }
          return url.startsWith('https:') || url.startsWith('http:')
        })
        .width('100%')
        .height('100%')
    }.width('100%').height('100%').backgroundColor('#FFFFFF')
  }
}
