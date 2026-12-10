export interface DuitkuInstructionTab {
  title: string;
  steps: string[];
}

export interface DuitkuInstructionResult {
  channelLabel: string;
  codeLabel: string;
  detailLabel: string;
  tabs: DuitkuInstructionTab[];
}

export function getDuitkuPaymentInstruction(params: {
  methodCode?: string | null;
  methodName?: string | null;
  paymentDetail?: string | null;
  amount: number;
}): DuitkuInstructionResult {
  const code = (params.methodCode || '').trim().toUpperCase();
  const name = (params.methodName || '').trim();
  const formattedAmount = `Rp ${new Intl.NumberFormat('id-ID').format(params.amount || 0)}`;
  const vaOrCode = params.paymentDetail || 'nomor di atas';

  if (code === 'I1' || name.toUpperCase().includes('BNI')) {
    return {
      channelLabel: name || 'BNI Virtual Account',
      codeLabel: code || 'I1',
      detailLabel: 'Nomor Virtual Account (VA)',
      tabs: [
        {
          title: 'BNI Mobile / wondr',
          steps: [
            'Buka aplikasi BNI Mobile Banking atau wondr by BNI.',
            'Pilih menu Transfer → Virtual Account Billing.',
            `Masukkan nomor Virtual Account ${vaOrCode}.`,
            `Pastikan nama tagihan dan nominal ${formattedAmount} sudah sesuai.`,
            'Masukkan password transaksi / PIN untuk menyelesaikan pembayaran.',
          ],
        },
        {
          title: 'ATM BNI',
          steps: [
            'Masukkan kartu ATM BNI dan PIN Anda.',
            'Pilih Menu Lain → Transfer → Dari Rekening Tabungan → Ke Rekening BNI.',
            `Masukkan nomor Virtual Account ${vaOrCode} sebagai rekening tujuan.`,
            `Periksa nominal ${formattedAmount}, lalu konfirmasi transaksi.`,
          ],
        },
        {
          title: 'Bank Lain (ATM Bersama/Prima)',
          steps: [
            'Pilih menu Transfer ke Bank Lain Online.',
            'Masukkan Kode Bank BNI (009) diikuti nomor Virtual Account di atas.',
            `Masukkan nominal tepat ${formattedAmount}, lalu selesaikan transaksi.`,
          ],
        },
      ],
    };
  }

  if (code === 'BC' || name.toUpperCase().includes('BCA')) {
    return {
      channelLabel: name || 'BCA Virtual Account',
      codeLabel: code || 'BC',
      detailLabel: 'Nomor Virtual Account (VA)',
      tabs: [
        {
          title: 'BCA mobile / myBCA',
          steps: [
            'Buka aplikasi BCA mobile (pilih m-BCA) atau myBCA.',
            'Pilih menu m-Transfer → BCA Virtual Account.',
            `Masukkan nomor BCA Virtual Account ${vaOrCode}.`,
            `Periksa rincian tagihan dan nominal ${formattedAmount}, lalu klik OK.`,
            'Masukkan PIN m-BCA / myBCA Anda untuk menyelesaikan pembayaran.',
          ],
        },
        {
          title: 'ATM BCA',
          steps: [
            'Masukkan kartu ATM BCA dan PIN Anda.',
            'Pilih Transaksi Lainnya → Transfer → ke Rek BCA Virtual Account.',
            `Masukkan nomor Virtual Account ${vaOrCode}, lalu tekan Benar.`,
            `Periksa nominal ${formattedAmount} pada layar konfirmasi, lalu pilih Ya.`,
          ],
        },
      ],
    };
  }

  if (code === 'BR' || name.toUpperCase().includes('BRI')) {
    return {
      channelLabel: name || 'BRI Virtual Account (BRIVA)',
      codeLabel: code || 'BR',
      detailLabel: 'Nomor Virtual Account (BRIVA)',
      tabs: [
        {
          title: 'BRImo',
          steps: [
            'Login ke aplikasi BRImo.',
            'Pilih menu Tagihan / Pembayaran → BRIVA.',
            `Pilih Tambah Transaksi Baru dan masukkan nomor BRIVA ${vaOrCode}.`,
            `Periksa nominal ${formattedAmount}, lalu masukkan PIN BRImo Anda.`,
          ],
        },
        {
          title: 'ATM BRI',
          steps: [
            'Masukkan kartu ATM BRI dan PIN Anda.',
            'Pilih Transaksi Lain → Pembayaran → Lainnya → BRIVA.',
            `Masukkan nomor BRIVA ${vaOrCode}, lalu tekan Benar.`,
            `Pastikan nominal ${formattedAmount} sesuai, lalu pilih Ya.`,
          ],
        },
      ],
    };
  }

  if (code === 'M2' || name.toUpperCase().includes('MANDIRI')) {
    return {
      channelLabel: name || 'Mandiri Virtual Account',
      codeLabel: code || 'M2',
      detailLabel: 'Nomor Virtual Account (VA)',
      tabs: [
        {
          title: "Livin' by Mandiri",
          steps: [
            "Buka aplikasi Livin' by Mandiri.",
            'Pilih menu Bayar → cari penyedia jasa Duitku / Virtual Account.',
            `Masukkan nomor Virtual Account ${vaOrCode}.`,
            `Periksa nominal tagihan ${formattedAmount}, lalu klik Lanjutkan & masukkan PIN.`,
          ],
        },
        {
          title: 'ATM Mandiri',
          steps: [
            'Masukkan kartu ATM Mandiri dan PIN Anda.',
            'Pilih Bayar/Beli → Lainnya → Lainnya → Multipayment.',
            'Masukkan kode penyedia jasa Duitku (5 digit awal nomor VA), lalu masukkan nomor VA lengkap.',
            `Pastikan nominal ${formattedAmount} sesuai, lalu tekan Ya.`,
          ],
        },
      ],
    };
  }

  if (code === 'BT' || name.toUpperCase().includes('PERMATA')) {
    return {
      channelLabel: name || 'Permata Virtual Account',
      codeLabel: code || 'BT',
      detailLabel: 'Nomor Virtual Account (VA)',
      tabs: [
        {
          title: 'PermataMobile X',
          steps: [
            'Buka aplikasi PermataMobile X.',
            'Pilih menu Pembayaran Tagihan → Virtual Account.',
            `Masukkan nomor Virtual Account ${vaOrCode}.`,
            `Periksa nominal ${formattedAmount}, lalu konfirmasi dengan PIN/OTP.`,
          ],
        },
        {
          title: 'ATM / Bank Lain',
          steps: [
            'Pilih menu Transfer ke Bank Lain Online.',
            `Masukkan Kode Bank Permata (013) + nomor Virtual Account ${vaOrCode}.`,
            `Masukkan nominal tepat ${formattedAmount}, lalu konfirmasi pembayaran.`,
          ],
        },
      ],
    };
  }

  if (code === 'B1' || name.toUpperCase().includes('CIMB')) {
    return {
      channelLabel: name || 'CIMB Niaga Virtual Account',
      codeLabel: code || 'B1',
      detailLabel: 'Nomor Virtual Account (VA)',
      tabs: [
        {
          title: 'OCTO Mobile',
          steps: [
            'Buka aplikasi OCTO Mobile.',
            'Pilih menu Transfer → ke Rekening CIMB Niaga / Virtual Account.',
            `Masukkan nomor Virtual Account ${vaOrCode} dan nominal ${formattedAmount}.`,
            'Periksa detail tagihan lalu masukkan PIN OCTO Mobile.',
          ],
        },
        {
          title: 'ATM / Bank Lain',
          steps: [
            'Pilih menu Transfer ke Bank Lain (Kode Bank CIMB Niaga: 022).',
            `Masukkan nomor Virtual Account ${vaOrCode} dan nominal ${formattedAmount}.`,
            'Ikuti instruksi di layar hingga transaksi berhasil.',
          ],
        },
      ],
    };
  }

  if (code === 'FT' || code === 'IR' || code === 'A2' || name.toUpperCase().includes('ALFA') || name.toUpperCase().includes('INDOMARET') || name.toUpperCase().includes('RETAIL')) {
    const storeLabel = code === 'IR' || name.toUpperCase().includes('INDOMARET') ? 'Indomaret' : 'Alfamart / Pegadaian / Kantor Pos';
    return {
      channelLabel: name || storeLabel,
      codeLabel: code || 'RETAIL',
      detailLabel: 'Kode Pembayaran (Payment Code)',
      tabs: [
        {
          title: `Gerai ${storeLabel}`,
          steps: [
            `Datang ke gerai ${storeLabel} terdekat sebelum batas waktu berakhir.`,
            'Sampaikan kepada kasir bahwa Anda ingin melakukan pembayaran Merchant Online / Duitku.',
            `Sebutkan atau tunjukkan Kode Pembayaran ${vaOrCode} kepada kasir.`,
            `Lakukan pembayaran sesuai total tagihan ${formattedAmount} dan simpan struk sebagai bukti.`,
          ],
        },
      ],
    };
  }

  if (['SP', 'NQ', 'DQ', 'GQ', 'SQ'].includes(code) || name.toUpperCase().includes('QRIS')) {
    return {
      channelLabel: name || 'QRIS',
      codeLabel: code || 'QRIS',
      detailLabel: 'Kode QRIS',
      tabs: [
        {
          title: 'Scan QRIS (Semua E-Wallet & M-Banking)',
          steps: [
            'Buka aplikasi E-Wallet (GoPay, OVO, DANA, ShopeePay, LinkAja) atau Mobile Banking berlogo QRIS.',
            'Pilih menu Scan / Bayar QRIS.',
            'Arahkan kamera ke kode QR di atas (atau unggah gambar QR dari galeri).',
            `Periksa nama merchant dan pastikan nominal ${formattedAmount} sudah sesuai, lalu masukkan PIN.`,
          ],
        },
      ],
    };
  }

  if (['OV', 'DA', 'SA', 'LA', 'SL', 'OL', 'LF', 'JP', 'LK'].includes(code)) {
    return {
      channelLabel: name || 'E-Wallet',
      codeLabel: code,
      detailLabel: 'Tautan Pembayaran',
      tabs: [
        {
          title: `Aplikasi ${name || 'E-Wallet'}`,
          steps: [
            'Klik tombol "Bayar Sekarang di Duitku" / "Buka Halaman Pembayaran Duitku".',
            code === 'OV'
              ? 'Masukkan nomor HP yang terdaftar di akun OVO Anda lalu buka notifikasi pembayaran di aplikasi OVO.'
              : 'Anda akan diarahkan ke aplikasi / halaman konfirmasi E-Wallet terkait.',
            `Periksa nominal ${formattedAmount} lalu konfirmasi pembayaran dengan PIN Anda.`,
          ],
        },
      ],
    };
  }

  if (code === 'VC' || name.toUpperCase().includes('CREDIT')) {
    return {
      channelLabel: name || 'Kartu Kredit',
      codeLabel: code || 'VC',
      detailLabel: 'Pembayaran Kartu Kredit',
      tabs: [
        {
          title: 'Visa / Mastercard',
          steps: [
            'Klik tombol "Bayar Sekarang di Duitku" / "Buka Halaman Pembayaran Duitku".',
            'Masukkan nomor kartu kredit (16 digit), masa berlaku (MM/YY), dan kode CVV.',
            `Verifikasi nominal ${formattedAmount} dan masukkan kode OTP 3D Secure dari bank penerbit kartu.`,
          ],
        },
      ],
    };
  }

  // Generic VA fallback (Maybank VA, BSI VA, Danamon, ATM Bersama, Artha Graha, Neo/BNC, dll.)
  return {
    channelLabel: name || 'Virtual Account Bank',
    codeLabel: code || 'VA',
    detailLabel: 'Nomor Virtual Account (VA)',
    tabs: [
      {
        title: 'Mobile Banking',
        steps: [
          'Buka aplikasi Mobile Banking Anda.',
          'Pilih menu Transfer → Virtual Account (atau Transfer ke Bank Lain Online jika berbeda bank).',
          `Masukkan nomor Virtual Account ${vaOrCode}.`,
          `Periksa nominal ${formattedAmount}, lalu masukkan PIN transaksi Anda.`,
        ],
      },
      {
        title: 'ATM',
        steps: [
          'Masukkan kartu ATM dan PIN Anda.',
          'Pilih menu Transfer → Virtual Account / Antar Bank Online.',
          `Masukkan nomor Virtual Account ${vaOrCode} dan nominal ${formattedAmount}.`,
          'Konfirmasi transaksi hingga struk bukti pembayaran tercetak.',
        ],
      },
    ],
  };
}
