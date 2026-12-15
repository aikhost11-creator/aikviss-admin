import { Component } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { urlConstant } from '../../shared/constant/urlConst';
import { siteConfigReqModel } from './site-configuration.model';
import { SharedService } from '../../shared/services/shared.service';
import { SiteConfigService } from './site-configuration.service';

@Component({
  selector: 'app-site-configuration',
  templateUrl: './site-configuration.component.html',
  styleUrl: './site-configuration.component.scss'
})
export class SiteConfigurationComponent {
  isDataLoaded : boolean = false;
  shipping: any = null;
  shippingSaving = false;
  readonly crazyThings = urlConstant.SiteConfigAPI.getSiteConfig.startsWith('https://api.crazything.store/');
  shippingError = '';
  shippingNotice = '';
  webhookToken = '';

  private setShipping(data: any) {
    this.shipping = { ...data, password: '' };
  }

  generateWebhookToken() {
    const bytes = crypto.getRandomValues(new Uint8Array(24));
    this.webhookToken = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  }

  copyWebhookToken() {
    navigator.clipboard.writeText(this.webhookToken).then(
      () => this.sharedservice.showAlert(1, 'Webhook token copied.'),
      () => this.sharedservice.showAlert(2, 'Could not copy the webhook token.'),
    );
  }

  saveShipping() {
    if (this.shippingSaving) return;
    this.shippingSaving = true;
    this.shippingError = '';
    this.shippingNotice = '';
    this.http.put<any>(urlConstant.FulfillmentAPI.settings, {
      ...this.shipping, webhookToken: this.webhookToken,
    }).subscribe({
      next: ({ data }) => {
        this.shippingSaving = false;
        this.setShipping(data);
        this.shippingNotice = data.provider === 'shiprocket' ? 'Shiprocket verified and active.' : 'Shipeaso is active.';
      },
      error: err => {
        this.shippingSaving = false;
        this.shippingError = err?.error?.error || 'Could not save shipping settings.';
      },
    });
  }
  siteConfig : siteConfigReqModel = new siteConfigReqModel();
 
  constructor(
    public sharedservice : SharedService,
    private siteconfigservice : SiteConfigService,
    private http: HttpClient,
  ){}

  ngOnInit(): void {
    this.getSiteConfig();
    this.http.get<any>(urlConstant.FulfillmentAPI.settings).subscribe({
      next: ({ data }) => { if (data.enabled) this.setShipping(data); },
      error: err => {
        if (err.status !== 404) this.sharedservice.showAlert(2, 'Could not load fulfillment settings.');
      },
    });
  }
  
  getSiteConfig(){
    this.siteconfigservice.getSiteConfig().subscribe((res : any) => {
      let config = res.data[0];
      this.siteConfig.currency        = config.currency        || '£';
      this.siteConfig.deliveryCharge  = config.deliveryCharge  ?? 20;
      this.siteConfig.primaryColor    = config.primaryColor    || '#7b10b9';
      this.siteConfig.metaPixelId     = config.metaPixelId     || '';
      this.siteConfig.metaAccessToken = config.metaAccessToken || '';
      this.siteConfig.buyNowText      = config.buyNowText      || 'BUY NOW';
      this.siteConfig.buyNowSubtext   = config.buyNowSubtext   || '';

      if (this.siteConfig.primaryColor) {
        this.sharedservice.setPrimaryColor(this.siteConfig.primaryColor);
      }
      this.sharedservice.siteConfig = config;
      this.isDataLoaded = true;
    })
  }
  
  updateSiteConfig(){
    const pixelId = String(this.siteConfig.metaPixelId || '').trim();
    if (this.crazyThings && pixelId && !/^\d{10,25}$/.test(pixelId)) {
      this.sharedservice.showAlert(2, 'Enter the numeric Meta Pixel ID from Events Manager.');
      return;
    }
    const payload = {
      currency:        this.siteConfig.currency,
      deliveryCharge:  this.siteConfig.deliveryCharge,
      primaryColor:    this.siteConfig.primaryColor,
      metaPixelId:     pixelId,
      metaAccessToken: this.siteConfig.metaAccessToken,
      buyNowText:      this.siteConfig.buyNowText,
      buyNowSubtext:   this.siteConfig.buyNowSubtext,
    };
    this.siteconfigservice.updateSiteConfig(payload).subscribe((res : any) => {
      if(res){
        this.sharedservice.setPrimaryColor(this.siteConfig.primaryColor);
        this.sharedservice.showAlert(1,'Configuration Updated Successfully');
      } else {
        this.sharedservice.showAlert(2,'Something Went Wrong');
      }
    }, err => {
      this.sharedservice.showAlert(2,'Technical Issue Found !');
    });
  }

}
