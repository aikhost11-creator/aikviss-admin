import { urlConstant } from '../../shared/constant/urlConst';
import { Component, OnInit, ViewChild, ElementRef, TemplateRef } from '@angular/core';
import { Router } from '@angular/router';
import { SharedService } from '../../shared/services/shared.service';
import { ProductsService } from './products.service';
import { NgbModal, NgbModalRef } from '@ng-bootstrap/ng-bootstrap';
import { DeleteConfirmationComponent } from '../../shared/components/delete-confirmation/delete-confirmation.component';
import { CategoriesService } from '../categories/categories.service';

@Component({
    selector: 'app-products',
    templateUrl: './products.component.html',
    styleUrl: './products.component.scss'
})
export class ProductsComponent implements OnInit {
    @ViewChild('csvFileInput') csvFileInput!: ElementRef<HTMLInputElement>;
    @ViewChild('reviewCsvInput') reviewCsvInput!: ElementRef<HTMLInputElement>;
    @ViewChild('reviewModal') reviewModalTpl!: TemplateRef<any>;

    dataList: any[] = [];
    searchTxt = '';
    page = 1;
    totalCount = 0;
    limit = 20;
    isDataLoaded = false;
    isTechnicalIssue = false;

    allCategories: any[] = [];
    filterCategoryId: number | null = null;

    isExporting = false;
    isImporting = false;

    // ── Reviews Modal ──────────────────────────────────────────────────────
    reviewModalRef: NgbModalRef | null = null;
    reviewProduct: any = null;          // current product for modal
    reviewList: any[] = [];
    reviewsLoading = false;
    reviewBulkImporting = false;

    // form state
    reviewEditMode = false;             // false = add, true = edit
    editingReview: any = null;          // review being edited
    reviewForm = this.emptyForm();

    reviewPhotos: { url: string; file?: File }[] = [];
    reviewPhotoUrl = '';
    reviewSaving = false;

    photosForReview(review: any): string[] {
        return review.reviewImages ?? (review.reviewImage ? [review.reviewImage] : []);
    }

    reviewPhotoSource(url: string): string {
        return url.startsWith('/api/product/review-media/')
            ? new URL(url, urlConstant.ProductAPI.getProductReviews).href
            : url;
    }

    private emptyForm() {
        return { reviewerName: '', rating: 5, title: '', body: '' };
    }

    constructor(
        public sharedservice: SharedService,
        private productsService: ProductsService,
        private categoriesService: CategoriesService,
        private modalService: NgbModal,
        private router: Router
    ) {}

    ngOnInit(): void {
        this.loadMeta();
        this.getDataList();
    }

    loadMeta() {
        this.categoriesService.getAll().subscribe((res: any) => { this.allCategories = res.data || []; });
    }

    getDataList() {
        this.isDataLoaded = false;
        const filters: any = {};
        if (this.filterCategoryId) filters.categoryId = this.filterCategoryId;

        this.productsService.getAllByPage(this.page, this.limit, this.searchTxt, filters).subscribe(
            (res: any) => {
                this.dataList = res.data || [];
                this.totalCount = res.totalCount || 0;
                this.isDataLoaded = true;
            },
            () => { this.isTechnicalIssue = true; this.sharedservice.showAlert(2, 'Technical Issue Found!'); }
        );
    }

    filterData() {
        this.page = 1;
        this.searchTxt = this.searchTxt.trim();
        this.getDataList();
    }

    clearFilters() {
        this.filterCategoryId = null;
        this.searchTxt = '';
        this.page = 1;
        this.getDataList();
    }

    goToAdd() { this.router.navigate(['/products/add']); }
    goToEdit(id: number) { this.router.navigate(['/products/edit', id]); }

    deleteData(id: number) {
        const modalRef = this.modalService.open(DeleteConfirmationComponent, { size: 'md', centered: true });
        modalRef.result.then(result => {
            if (result) {
                this.productsService.delete(id).subscribe(
                    () => { this.sharedservice.showAlert(1, 'Deleted Successfully'); this.getDataList(); },
                    () => this.sharedservice.showAlert(2, 'Something Went Wrong')
                );
            }
        }).catch(() => {});
    }

    updateStatus(newStatus: boolean, id: number) {
        this.productsService.updateStatus(id, { isActive: newStatus }).subscribe(
            () => { this.getDataList(); this.sharedservice.showAlert(1, 'Status Updated'); },
            () => this.sharedservice.showAlert(2, 'Something Went Wrong')
        );
    }

    updateFeatured(newFeatured: boolean, id: number) {
        this.productsService.updateFeatured(id, { isFeatured: newFeatured }).subscribe(
            () => { this.getDataList(); this.sharedservice.showAlert(1, newFeatured ? 'Marked as Featured' : 'Removed from Featured'); },
            () => this.sharedservice.showAlert(2, 'Something Went Wrong')
        );
    }

    getFirstImage(images: string[]): string { return images?.[0] || ''; }

    duplicateProduct(id: number) {
        this.productsService.duplicate(id).subscribe(
            (res: any) => {
                this.sharedservice.showAlert(1, 'Product duplicated! Redirecting to edit...');
                this.getDataList();
                setTimeout(() => this.router.navigate(['/products/edit', res.data.id]), 800);
            },
            () => this.sharedservice.showAlert(2, 'Something Went Wrong')
        );
    }

    exportCSV(): void {
        if (this.isExporting) return;
        this.isExporting = true;

        const url = this.productsService.exportCSV(this.searchTxt, this.filterCategoryId);
        const rawToken = localStorage.getItem('admin_token');
        const token = rawToken ? atob(rawToken).replace(/"/g, '') : '';

        fetch(url, { headers: { Authorization: token } })
            .then((res) => {
                if (!res.ok) throw new Error('Export failed');
                return res.blob();
            })
            .then((blob) => {
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = `products_${new Date().toISOString().split('T')[0]}.csv`;
                a.click();
                URL.revokeObjectURL(a.href);
                this.sharedservice.showAlert(1, 'Products exported successfully');
                this.isExporting = false;
            })
            .catch(() => {
                this.sharedservice.showAlert(2, 'Export failed. Please try again.');
                this.isExporting = false;
            });
    }

    triggerImport(): void {
        this.csvFileInput?.nativeElement?.click();
    }

    onImportFileSelected(event: Event): void {
        const input = event.target as HTMLInputElement;
        const file = input.files?.[0];
        input.value = '';
        if (!file) return;

        if (!file.name.toLowerCase().endsWith('.csv')) {
            this.sharedservice.showAlert(2, 'Please select a .csv file');
            return;
        }

        if (this.isImporting) return;
        this.isImporting = true;

        this.productsService.importCSV(file, 'upsert').subscribe({
            next: (res: any) => {
                this.isImporting = false;
                const msg = `Import done: ${res.created || 0} created, ${res.updated || 0} updated, ${res.skipped || 0} skipped, ${res.failed || 0} failed`;
                this.sharedservice.showAlert(res.failed ? 2 : 1, msg);
                this.getDataList();
            },
            error: (err) => {
                this.isImporting = false;
                this.sharedservice.showAlert(2, err?.error?.error || 'Import failed');
            }
        });
    }

    // ── Reviews Modal ──────────────────────────────────────────────────────
    openReviews(product: any) {
        this.cancelForm();
        this.reviewProduct = product;
        this.reviewList = [];
        this.reviewForm = this.emptyForm();
        this.reviewEditMode = false;
        this.editingReview = null;
        this.reviewModalRef = this.modalService.open(this.reviewModalTpl, { size: 'lg', centered: true, scrollable: true });
        this.reviewModalRef.hidden.subscribe(() => this.cancelForm());
        this.loadReviews();
    }

    loadReviews() {
        this.reviewsLoading = true;
        this.productsService.getProductReviews(this.reviewProduct.id).subscribe(
            (res: any) => { this.reviewList = res.data || []; this.reviewsLoading = false; },
            () => { this.sharedservice.showAlert(2, 'Could not load reviews'); this.reviewsLoading = false; }
        );
    }

    startAdd() {
        this.cancelForm();
    }

    startEdit(r: any) {
        this.cancelForm();
        this.reviewPhotos = this.photosForReview(r).map(url => ({ url }));
        this.reviewEditMode = true;
        this.editingReview = r;
        this.reviewForm = {
            reviewerName: r.reviewerName || '',
            rating: r.rating || 5,
            title: r.title || '',
            body: r.body || ''
        };
    }

    cancelForm() {
        this.reviewPhotos.forEach(photo => { if (photo.file) URL.revokeObjectURL(photo.url); });
        this.reviewPhotos = [];
        this.reviewPhotoUrl = '';
        this.reviewEditMode = false;
        this.editingReview = null;
        this.reviewForm = this.emptyForm();
    }

    selectReviewPhotos(event: Event) {
        const input = event.target as HTMLInputElement;
        const files = Array.from(input.files ?? []);
        input.value = '';
        if (files.length + this.reviewPhotos.length > 5) {
            this.sharedservice.showAlert(2, 'You can attach up to 5 photos.');
            return;
        }
        if (files.some(file => !/^(image\/(jpeg|png|webp))$/.test(file.type) || file.size > 4 * 1024 * 1024)) {
            this.sharedservice.showAlert(2, 'Choose JPG, PNG or WebP photos up to 4 MB each.');
            return;
        }
        this.reviewPhotos.push(...files.map(file => ({ file, url: URL.createObjectURL(file) })));
    }

    addReviewPhotoUrl() {
        const url = this.reviewPhotoUrl.trim();
        if (!/^https?:\/\//i.test(url) || url.length > 500) {
            this.sharedservice.showAlert(2, 'Enter a valid image URL.');
            return;
        }
        this.reviewPhotos.push({ url });
        this.reviewPhotoUrl = '';
    }

    removeReviewPhoto(index: number) {
        const [photo] = this.reviewPhotos.splice(index, 1);
        if (photo.file) URL.revokeObjectURL(photo.url);
    }

    saveReview() {
        if (this.reviewSaving) return;
        if (!this.reviewForm.reviewerName?.trim()) {
            this.sharedservice.showAlert(2, 'Customer name is required');
            return;
        }
        if (!this.reviewForm.rating || this.reviewForm.rating < 1 || this.reviewForm.rating > 5) {
            this.sharedservice.showAlert(2, 'Please select a rating (1-5)');
            return;
        }
        const payload = new FormData();
        Object.entries(this.reviewForm).forEach(([key, value]) => payload.append(key, String(value)));
        payload.append('reviewImages', JSON.stringify(this.reviewPhotos.filter(photo => !photo.file).map(photo => photo.url)));
        for (const photo of this.reviewPhotos) {
            if (photo.file) payload.append('photos', photo.file);
        }

        const editingId = this.editingReview?.id;
        const request = editingId
            ? this.productsService.adminUpdateReview(editingId, payload)
            : this.productsService.adminAddReview(this.reviewProduct.id, payload);
        this.reviewSaving = true;
        request.subscribe({
            next: () => {
                this.reviewSaving = false;
                this.sharedservice.showAlert(1, editingId ? 'Review updated!' : 'Review added!');
                this.cancelForm();
                this.loadReviews();
                this.getDataList();
            },
            error: err => {
                this.reviewSaving = false;
                this.sharedservice.showAlert(2, err?.error?.error || 'Could not save review. Please try again.');
            }
        });
    }

    deleteReview(reviewId: number) {
        if (!confirm('Delete this review?')) return;
        this.productsService.deleteReview(reviewId).subscribe(
            () => { this.sharedservice.showAlert(1, 'Review deleted'); this.loadReviews(); this.getDataList(); },
            () => this.sharedservice.showAlert(2, 'Delete failed')
        );
    }

    toggleReviewStatus(r: any) {
        this.productsService.updateReviewStatus(r.id, { isActive: !r.isActive }).subscribe(
            () => { this.sharedservice.showAlert(1, 'Status updated'); this.loadReviews(); this.getDataList(); },
            () => this.sharedservice.showAlert(2, 'Update failed')
        );
    }

    downloadReviewCsvSample() {
        const csv = [
            'reviewerName,rating,title,body,reviewImage',
            'Rahul Sharma,5,Best product,Loved the quality and fit,https://example.com/photo1.jpg',
            'Priya Patel,4,Good value,Nice fabric delivery was fast,',
            'Amit Kumar,5,Perfect,Exactly as shown on website,'
        ].join('\n');
        const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `reviews-sample-${this.reviewProduct?.id || 'product'}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    }

    triggerReviewCsvPick() {
        this.reviewCsvInput?.nativeElement?.click();
    }

    onReviewCsvSelected(ev: Event) {
        const input = ev.target as HTMLInputElement;
        const file = input.files?.[0];
        if (!file || !this.reviewProduct?.id) return;
        if (!/\.csv$/i.test(file.name) && file.type !== 'text/csv') {
            this.sharedservice.showAlert(2, 'Please select a .csv file');
            input.value = '';
            return;
        }
        this.reviewBulkImporting = true;
        this.productsService.adminBulkAddReviews(this.reviewProduct.id, file).subscribe({
            next: (res: any) => {
                this.reviewBulkImporting = false;
                input.value = '';
                const created = res.created ?? 0;
                const skipped = res.skipped ?? 0;
                this.sharedservice.showAlert(1, `Bulk done: ${created} added` + (skipped ? `, ${skipped} skipped` : ''));
                this.loadReviews();
                this.getDataList();
            },
            error: (err) => {
                this.reviewBulkImporting = false;
                input.value = '';
                this.sharedservice.showAlert(2, err?.error?.error || 'Bulk import failed');
            }
        });
    }

    starRange = [1, 2, 3, 4, 5];
}
