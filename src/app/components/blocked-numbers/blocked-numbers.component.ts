import { Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { SharedService } from '../../shared/services/shared.service';
import { urlConstant } from '../../shared/constant/urlConst';

@Component({
    selector: 'app-blocked-numbers',
    standalone: false,
    templateUrl: './blocked-numbers.component.html',
    styleUrls: ['./blocked-numbers.component.scss']
})
export class BlockedNumbersComponent implements OnInit {
    @ViewChild('csvInput') csvInput!: ElementRef<HTMLInputElement>;

    rows: any[] = [];
    totalCount = 0;
    page = 1;
    limit = 20;
    searchTxt = '';
    loading = false;

    form = { mobile: '', note: '' };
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

        this.http.get<any>(urlConstant.BlockedMobileAPI.getAll, { params }).subscribe({
            next: (res) => {
                this.rows = res.data || [];
                this.totalCount = res.totalCount || 0;
                this.loading = false;
            },
            error: (err) => {
                this.loading = false;
                this.sharedService.showAlert(2, err?.error?.error || 'Could not load numbers');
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

    startEdit(row: any): void {
        this.editingId = row.id;
        this.form = { mobile: row.mobile || '', note: row.note || '' };
    }

    cancelEdit(): void {
        this.editingId = null;
        this.form = { mobile: '', note: '' };
    }

    save(): void {
        const mobile = (this.form.mobile || '').trim();
        if (!mobile) {
            this.sharedService.showAlert(2, 'Mobile number is required');
            return;
        }
        this.saving = true;
        const body = { mobile, note: (this.form.note || '').trim() };
        const req = this.editingId
            ? this.http.put<any>(urlConstant.BlockedMobileAPI.update + this.editingId, body)
            : this.http.post<any>(urlConstant.BlockedMobileAPI.create, body);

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
        if (!confirm(`Remove ${row.mobile} from the blocked list?`)) return;
        this.http.delete<any>(urlConstant.BlockedMobileAPI.delete + row.id).subscribe({
            next: () => {
                this.sharedService.showAlert(1, 'Number removed');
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
        this.http.post<any>(urlConstant.BlockedMobileAPI.uploadCsv, data).subscribe({
            next: (res) => {
                this.uploading = false;
                const added = res.added ?? 0;
                const already = res.alreadyThere ?? 0;
                this.sharedService.showAlert(1, `${added} blocked` + (already ? `, ${already} already in the list` : ''));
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
        const csv = [
            'mobile,note',
            '9876543210,sample row — delete this',
            '9123456789,'
        ].join('\n');
        const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'blocked-numbers-sample.csv';
        a.click();
        URL.revokeObjectURL(url);
    }
}
