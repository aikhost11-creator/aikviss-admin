import { Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { SharedService } from '../../shared/services/shared.service';
import { urlConstant } from '../../shared/constant/urlConst';

@Component({
    selector: 'app-allowed-pincodes',
    standalone: false,
    templateUrl: './allowed-pincodes.component.html',
    styleUrls: ['./allowed-pincodes.component.scss']
})
export class AllowedPincodesComponent implements OnInit {
    @ViewChild('csvInput') csvInput!: ElementRef<HTMLInputElement>;

    rows: any[] = [];
    totalCount = 0;
    page = 1;
    limit = 20;
    searchTxt = '';
    loading = false;
    validateOn = false;
    savingSwitch = false;

    form = { pincode: '', note: '' };
    editingId: number | null = null;
    saving = false;
    uploading = false;

    constructor(
        public sharedService: SharedService,
        private http: HttpClient
    ) {}

    ngOnInit(): void {
        this.load();
    }

    load(): void {
        this.loading = true;
        let params = new HttpParams()
            .set('page', String(this.page))
            .set('limit', String(this.limit));
        if (this.searchTxt.trim()) params = params.set('search', this.searchTxt.trim());

        this.http.get<any>(urlConstant.AllowedPincodeAPI.getAll, { params }).subscribe({
            next: (res) => {
                this.rows = res.data || [];
                this.totalCount = res.totalCount || 0;
                this.validateOn = !!res.is_validate_pincode;
                this.loading = false;
            },
            error: (err) => {
                this.loading = false;
                this.sharedService.showAlert(2, err?.error?.error || 'Could not load pincodes');
            }
        });
    }

    search(): void {
        this.page = 1;
        this.load();
    }

    clearSearch(): void {
        this.searchTxt = '';
        this.page = 1;
        this.load();
    }

    prev(): void {
        if (this.page <= 1) return;
        this.page--;
        this.load();
    }

    next(): void {
        if (this.page * this.limit >= this.totalCount) return;
        this.page++;
        this.load();
    }

    get fromRow(): number {
        if (!this.totalCount) return 0;
        return (this.page - 1) * this.limit + 1;
    }

    get toRow(): number {
        return Math.min(this.page * this.limit, this.totalCount);
    }

    toggleValidate(ev: Event): void {
        const input = ev.target as HTMLInputElement;
        const next = input.checked;
        if (next && this.totalCount === 0) {
            const ok = confirm('The list is empty. If you turn this on, no pincode can place an order until you add some. Turn it on?');
            if (!ok) {
                input.checked = false;
                return;
            }
        }
        this.savingSwitch = true;
        this.http.put<any>(urlConstant.AllowedPincodeAPI.settings, { is_validate_pincode: next }).subscribe({
            next: (res) => {
                this.savingSwitch = false;
                this.validateOn = !!res.is_validate_pincode;
                this.sharedService.showAlert(1, res.message || 'Saved');
            },
            error: (err) => {
                this.savingSwitch = false;
                input.checked = this.validateOn;
                this.sharedService.showAlert(2, err?.error?.error || 'Could not save switch');
            }
        });
    }

    startEdit(row: any): void {
        this.editingId = row.id;
        this.form = { pincode: row.pincode || '', note: row.note || '' };
    }

    cancelEdit(): void {
        this.editingId = null;
        this.form = { pincode: '', note: '' };
    }

    save(): void {
        const pincode = (this.form.pincode || '').trim();
        if (!pincode) {
            this.sharedService.showAlert(2, 'Pincode is required');
            return;
        }
        this.saving = true;
        const body = { pincode, note: (this.form.note || '').trim() };
        const req = this.editingId
            ? this.http.put<any>(urlConstant.AllowedPincodeAPI.update + this.editingId, body)
            : this.http.post<any>(urlConstant.AllowedPincodeAPI.create, body);

        req.subscribe({
            next: (res) => {
                this.saving = false;
                this.sharedService.showAlert(1, res.message || 'Saved');
                this.cancelEdit();
                this.load();
            },
            error: (err) => {
                this.saving = false;
                this.sharedService.showAlert(2, err?.error?.error || 'Could not save');
            }
        });
    }

    remove(row: any): void {
        if (!confirm(`Remove pincode ${row.pincode} from the allowed list?`)) return;
        this.http.delete<any>(urlConstant.AllowedPincodeAPI.delete + row.id).subscribe({
            next: () => {
                this.sharedService.showAlert(1, 'Pincode removed');
                if (this.editingId === row.id) this.cancelEdit();
                if (this.rows.length === 1 && this.page > 1) this.page--;
                this.load();
            },
            error: (err) => this.sharedService.showAlert(2, err?.error?.error || 'Delete failed')
        });
    }

    pickCsv(): void {
        this.csvInput?.nativeElement?.click();
    }

    onCsv(ev: Event): void {
        const input = ev.target as HTMLInputElement;
        const file = input.files?.[0];
        input.value = '';
        if (!file) return;
        if (!/\.csv$/i.test(file.name) && file.type !== 'text/csv' && !file.name.toLowerCase().endsWith('.txt')) {
            this.sharedService.showAlert(2, 'Please select a .csv file');
            return;
        }
        const data = new FormData();
        data.append('file', file);
        this.uploading = true;
        this.http.post<any>(urlConstant.AllowedPincodeAPI.uploadCsv, data).subscribe({
            next: (res) => {
                this.uploading = false;
                const added = res.added ?? 0;
                const already = res.alreadyThere ?? 0;
                this.sharedService.showAlert(1, `${added} added` + (already ? `, ${already} already in the list` : ''));
                this.page = 1;
                this.load();
            },
            error: (err) => {
                this.uploading = false;
                this.sharedService.showAlert(2, err?.error?.error || 'CSV upload failed');
            }
        });
    }

    downloadSample(): void {
        const csv = ['pincode,note', '380001,Ahmedabad sample', '110001,'].join('\n');
        const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'allowed-pincodes-sample.csv';
        a.click();
        URL.revokeObjectURL(url);
    }
}
