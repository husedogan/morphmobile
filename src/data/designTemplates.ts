// [DS-04] 20 Offline Design Templates (Zero network/asset dependencies)

import {DesignDocument} from '../engine/designEngine';

export interface DesignTemplateEntry {
  id: string;
  category: 'social' | 'story' | 'youtube' | 'slide' | 'print';
  nameTr: string;
  nameEn: string;
  doc: DesignDocument;
}

function makeDoc(
  id: string,
  title: string,
  width: number,
  height: number,
  background: string,
  layers: DesignDocument['pages'][0]['layers']
): DesignDocument {
  return {
    schemaVersion: 1,
    id,
    title,
    width,
    height,
    updatedAt: 0,
    pages: [{id: `${id}_p1`, name: 'Sayfa 1', background, layers}],
  };
}

export const OFFLINE_DESIGN_TEMPLATES: DesignTemplateEntry[] = [
  {
    id: 'tpl_ig_minimal_quote',
    category: 'social',
    nameTr: 'Minimal Alıntı (1:1)',
    nameEn: 'Minimal Quote (1:1)',
    doc: makeDoc('tpl_ig_minimal_quote', 'Minimal Quote', 1080, 1080, '#0F172A', [
      {id: 's1', kind: 'shape', name: 'Accent Bar', shape: 'rect', x: 96, y: 220, width: 140, height: 14, fill: '#38BDF8', brandRole: 'accent'},
      {id: 't1', kind: 'text', name: 'Quote', x: 96, y: 280, width: 888, height: 340, text: 'Sadelik en yüksek gelişmişlik düzeyidir.', fontSize: 66, fontWeight: 'bold', color: '#F8FAFC', brandRole: 'text'},
      {id: 't2', kind: 'text', name: 'Author', x: 96, y: 740, width: 520, height: 60, text: '— MORPH STUDIO', fontSize: 30, color: '#94A3B8', brandRole: 'secondary'},
    ]),
  },
  {
    id: 'tpl_ig_product_launch',
    category: 'social',
    nameTr: 'Ürün Lansmanı',
    nameEn: 'Product Launch',
    doc: makeDoc('tpl_ig_product_launch', 'Product Launch', 1080, 1080, '#F8FAFC', [
      {id: 's1', kind: 'shape', name: 'Badge', shape: 'pill', x: 90, y: 90, width: 260, height: 64, fill: '#2563EB', brandRole: 'accent'},
      {id: 't1', kind: 'text', name: 'Badge Text', x: 120, y: 105, width: 200, height: 40, text: 'YENİ SÜRÜM', fontSize: 28, fontWeight: 'bold', color: '#FFFFFF'},
      {id: 't2', kind: 'text', name: 'Headline', x: 90, y: 220, width: 900, height: 220, text: 'Daha Hızlı. Daha Hafif.', fontSize: 84, fontWeight: 'bold', color: '#0F172A', brandRole: 'primary'},
      {id: 's2', kind: 'shape', name: 'Card', shape: 'rect', x: 90, y: 510, width: 900, height: 460, fill: '#E2E8F0', brandRole: 'secondary'},
    ]),
  },
  {
    id: 'tpl_ig_sale_banner',
    category: 'social',
    nameTr: 'Kampanya Duyurusu',
    nameEn: 'Sale Promo Banner',
    doc: makeDoc('tpl_ig_sale_banner', 'Sale Promo', 1080, 1080, '#18181B', [
      {id: 's1', kind: 'shape', name: 'Circle', shape: 'circle', x: 640, y: 120, width: 320, height: 320, fill: '#F43F5E', brandRole: 'accent'},
      {id: 't1', kind: 'text', name: 'Percent', x: 680, y: 230, width: 240, height: 100, text: '%40', fontSize: 92, fontWeight: 'bold', color: '#FFFFFF', textAlign: 'center'},
      {id: 't2', kind: 'text', name: 'Title', x: 84, y: 520, width: 912, height: 180, text: 'HAFTA SONU İNDİRİMİ', fontSize: 72, fontWeight: 'bold', color: '#FFFFFF'},
      {id: 't3', kind: 'text', name: 'Sub', x: 84, y: 740, width: 780, height: 80, text: 'Tüm seçili ürünlerde geçerli', fontSize: 36, color: '#D4D4D8'},
    ]),
  },
  {
    id: 'tpl_ig_tips_card',
    category: 'social',
    nameTr: '3 İpucu Kartı',
    nameEn: '3 Quick Tips Card',
    doc: makeDoc('tpl_ig_tips_card', '3 Quick Tips', 1080, 1080, '#FFFBEB', [
      {id: 't1', kind: 'text', name: 'Title', x: 80, y: 90, width: 920, height: 120, text: '3 Hızlı Verimlilik İpucu', fontSize: 64, fontWeight: 'bold', color: '#1C1917'},
      {id: 's1', kind: 'shape', name: 'Box1', shape: 'rect', x: 80, y: 260, width: 920, height: 190, fill: '#FEF3C7', brandRole: 'secondary'},
      {id: 't2', kind: 'text', name: 'Tip1', x: 110, y: 310, width: 860, height: 100, text: '01 · Dosyaları toplu dönüştür', fontSize: 40, fontWeight: 'bold', color: '#78350F'},
      {id: 's2', kind: 'shape', name: 'Box2', shape: 'rect', x: 80, y: 490, width: 920, height: 190, fill: '#FEF3C7'},
      {id: 't3', kind: 'text', name: 'Tip2', x: 110, y: 540, width: 860, height: 100, text: '02 · Çevrimdışı PDF düzenle', fontSize: 40, fontWeight: 'bold', color: '#78350F'},
      {id: 's3', kind: 'shape', name: 'Box3', shape: 'rect', x: 80, y: 720, width: 920, height: 190, fill: '#FEF3C7'},
      {id: 't4', kind: 'text', name: 'Tip3', x: 110, y: 770, width: 860, height: 100, text: '03 · Gizlilik üstverilerini temizle', fontSize: 40, fontWeight: 'bold', color: '#78350F'},
    ]),
  },
  {
    id: 'tpl_story_announce',
    category: 'story',
    nameTr: 'Hikaye Duyurusu (9:16)',
    nameEn: 'Story Announcement (9:16)',
    doc: makeDoc('tpl_story_announce', 'Story Announce', 1080, 1920, '#111827', [
      {id: 's1', kind: 'shape', name: 'Glow', shape: 'circle', x: 240, y: 260, width: 600, height: 600, fill: '#2563EB', opacity: 0.25, brandRole: 'accent'},
      {id: 't1', kind: 'text', name: 'Top', x: 96, y: 420, width: 888, height: 80, text: 'YENİ DUYURU', fontSize: 34, fontWeight: 'bold', color: '#60A5FA', textAlign: 'center'},
      {id: 't2', kind: 'text', name: 'Headline', x: 96, y: 540, width: 888, height: 340, text: 'Her Şey Tek Uygulamada', fontSize: 88, fontWeight: 'bold', color: '#FFFFFF', textAlign: 'center'},
      {id: 's2', kind: 'shape', name: 'CTA', shape: 'pill', x: 240, y: 1480, width: 600, height: 110, fill: '#3B82F6', brandRole: 'accent'},
      {id: 't3', kind: 'text', name: 'CTAText', x: 240, y: 1510, width: 600, height: 60, text: 'ŞİMDİ İNCELE', fontSize: 38, fontWeight: 'bold', color: '#FFFFFF', textAlign: 'center'},
    ]),
  },
  {
    id: 'tpl_story_countdown',
    category: 'story',
    nameTr: 'Etkinlik Hikayesi',
    nameEn: 'Event Story Card',
    doc: makeDoc('tpl_story_countdown', 'Event Story', 1080, 1920, '#042F2E', [
      {id: 't1', kind: 'text', name: 'Date', x: 100, y: 340, width: 880, height: 90, text: '24 OCAK · 20:00', fontSize: 44, fontWeight: 'bold', color: '#2DD4BF'},
      {id: 't2', kind: 'text', name: 'Event', x: 100, y: 480, width: 880, height: 320, text: 'Canlı Tasarım Atölyesi', fontSize: 92, fontWeight: 'bold', color: '#F0FDFA'},
      {id: 's1', kind: 'shape', name: 'Line', shape: 'rect', x: 100, y: 900, width: 320, height: 10, fill: '#14B8A6', brandRole: 'accent'},
      {id: 't3', kind: 'text', name: 'Desc', x: 100, y: 960, width: 880, height: 220, text: 'Ücretsiz katılım için bağlantıya dokun.', fontSize: 42, color: '#99F6E4'},
    ]),
  },
  {
    id: 'tpl_story_poll',
    category: 'story',
    nameTr: 'Soru & Anket Hikayesi',
    nameEn: 'Q&A / Poll Story',
    doc: makeDoc('tpl_story_poll', 'Poll Story', 1080, 1920, '#F8FAFC', [
      {id: 's1', kind: 'shape', name: 'Card', shape: 'rect', x: 80, y: 420, width: 920, height: 860, fill: '#0F172A', brandRole: 'primary'},
      {id: 't1', kind: 'text', name: 'Q', x: 140, y: 540, width: 800, height: 260, text: 'Hangisini daha çok kullanıyorsun?', fontSize: 66, fontWeight: 'bold', color: '#FFFFFF'},
      {id: 's2', kind: 'shape', name: 'OptA', shape: 'pill', x: 140, y: 880, width: 800, height: 110, fill: '#1E293B'},
      {id: 't2', kind: 'text', name: 'OptAText', x: 180, y: 912, width: 720, height: 50, text: 'A · PDF Düzenleyici', fontSize: 38, fontWeight: 'bold', color: '#38BDF8'},
      {id: 's3', kind: 'shape', name: 'OptB', shape: 'pill', x: 140, y: 1030, width: 800, height: 110, fill: '#1E293B'},
      {id: 't3', kind: 'text', name: 'OptBText', x: 180, y: 1062, width: 720, height: 50, text: 'B · Video Stüdyosu', fontSize: 38, fontWeight: 'bold', color: '#F472B6'},
    ]),
  },
  {
    id: 'tpl_story_review',
    category: 'story',
    nameTr: 'Müşteri Yorumu',
    nameEn: 'Customer Testimonial',
    doc: makeDoc('tpl_story_review', 'Testimonial', 1080, 1920, '#FEF2F2', [
      {id: 't1', kind: 'text', name: 'Stars', x: 100, y: 460, width: 880, height: 80, text: '★★★★★', fontSize: 64, color: '#F59E0B', textAlign: 'center'},
      {id: 't2', kind: 'text', name: 'Body', x: 110, y: 600, width: 860, height: 420, text: '“İnternetsiz çalışması ve hızı iş akışımızı tamamen değiştirdi.”', fontSize: 58, fontWeight: 'bold', color: '#1F2937', textAlign: 'center'},
      {id: 't3', kind: 'text', name: 'Who', x: 110, y: 1120, width: 860, height: 80, text: 'AYŞE K. · ÜRÜN TASARIMCISI', fontSize: 32, color: '#6B7280', textAlign: 'center'},
    ]),
  },
  {
    id: 'tpl_yt_bold',
    category: 'youtube',
    nameTr: 'YouTube Vurucu Kapak',
    nameEn: 'YouTube Bold Thumb',
    doc: makeDoc('tpl_yt_bold', 'YouTube Bold', 1280, 720, '#09090B', [
      {id: 's1', kind: 'shape', name: 'Highlight', shape: 'rect', x: 64, y: 96, width: 420, height: 76, fill: '#FACC15', brandRole: 'accent'},
      {id: 't1', kind: 'text', name: 'Tag', x: 84, y: 112, width: 380, height: 52, text: '2026 REHBERİ', fontSize: 38, fontWeight: 'bold', color: '#09090B'},
      {id: 't2', kind: 'text', name: 'Headline', x: 64, y: 210, width: 760, height: 340, text: '5 DAKİKADA PROFESYONEL MONTAJ', fontSize: 78, fontWeight: 'bold', color: '#FFFFFF'},
    ]),
  },
  {
    id: 'tpl_yt_vs',
    category: 'youtube',
    nameTr: 'Karşılaştırma (VS)',
    nameEn: 'Comparison VS Thumb',
    doc: makeDoc('tpl_yt_vs', 'YouTube VS', 1280, 720, '#0F172A', [
      {id: 's1', kind: 'shape', name: 'Left', shape: 'rect', x: 0, y: 0, width: 640, height: 720, fill: '#1D4ED8'},
      {id: 's2', kind: 'shape', name: 'Right', shape: 'rect', x: 640, y: 0, width: 640, height: 720, fill: '#BE123C'},
      {id: 's3', kind: 'shape', name: 'Badge', shape: 'circle', x: 550, y: 270, width: 180, height: 180, fill: '#FACC15', brandRole: 'accent'},
      {id: 't1', kind: 'text', name: 'VS', x: 560, y: 318, width: 160, height: 80, text: 'VS', fontSize: 74, fontWeight: 'bold', color: '#09090B', textAlign: 'center'},
      {id: 't2', kind: 'text', name: 'L', x: 60, y: 300, width: 440, height: 120, text: 'ESKİ', fontSize: 82, fontWeight: 'bold', color: '#FFFFFF', textAlign: 'center'},
      {id: 't3', kind: 'text', name: 'R', x: 780, y: 300, width: 440, height: 120, text: 'YENİ', fontSize: 82, fontWeight: 'bold', color: '#FFFFFF', textAlign: 'center'},
    ]),
  },
  {
    id: 'tpl_yt_tutorial',
    category: 'youtube',
    nameTr: 'Eğitim / Nasıl Yapılır',
    nameEn: 'Tutorial Thumbnail',
    doc: makeDoc('tpl_yt_tutorial', 'YouTube Tutorial', 1280, 720, '#ECFDF5', [
      {id: 's1', kind: 'shape', name: 'Side', shape: 'rect', x: 0, y: 0, width: 32, height: 720, fill: '#059669', brandRole: 'accent'},
      {id: 't1', kind: 'text', name: 'Title', x: 96, y: 150, width: 880, height: 260, text: 'ADIM ADIM BAŞLANGIÇ', fontSize: 86, fontWeight: 'bold', color: '#064E3B'},
      {id: 't2', kind: 'text', name: 'Sub', x: 96, y: 460, width: 760, height: 90, text: 'Sıfırdan ileri seviyeye tam rehber', fontSize: 42, color: '#047857'},
    ]),
  },
  {
    id: 'tpl_yt_podcast',
    category: 'youtube',
    nameTr: 'Podcast Bölüm Kapağı',
    nameEn: 'Podcast Episode Cover',
    doc: makeDoc('tpl_yt_podcast', 'Podcast Cover', 1280, 720, '#1E1B4B', [
      {id: 't1', kind: 'text', name: 'Ep', x: 88, y: 100, width: 420, height: 64, text: 'BÖLÜM #42', fontSize: 38, fontWeight: 'bold', color: '#A78BFA'},
      {id: 't2', kind: 'text', name: 'Title', x: 88, y: 200, width: 1080, height: 240, text: 'Dijital Gizlilik ve Yerel Araçlar', fontSize: 78, fontWeight: 'bold', color: '#FFFFFF'},
      {id: 's1', kind: 'shape', name: 'Wave', shape: 'pill', x: 88, y: 540, width: 360, height: 18, fill: '#818CF8', brandRole: 'accent'},
    ]),
  },
  {
    id: 'tpl_slide_cover',
    category: 'slide',
    nameTr: 'Sunum Kapak Slaytı',
    nameEn: 'Deck Title Slide',
    doc: makeDoc('tpl_slide_cover', 'Presentation Cover', 1920, 1080, '#0F172A', [
      {id: 's1', kind: 'shape', name: 'Accent', shape: 'rect', x: 140, y: 240, width: 180, height: 16, fill: '#38BDF8', brandRole: 'accent'},
      {id: 't1', kind: 'text', name: 'Title', x: 140, y: 300, width: 1560, height: 240, text: '2026 Ürün Yol Haritası', fontSize: 108, fontWeight: 'bold', color: '#F8FAFC'},
      {id: 't2', kind: 'text', name: 'Subtitle', x: 140, y: 580, width: 1200, height: 120, text: 'Çeyrek hedefleri, mimari kararlar ve canlı metrikler', fontSize: 44, color: '#94A3B8'},
    ]),
  },
  {
    id: 'tpl_slide_kpi',
    category: 'slide',
    nameTr: '3 KPI Metrik Slaytı',
    nameEn: '3 KPI Metrics Slide',
    doc: makeDoc('tpl_slide_kpi', 'KPI Slide', 1920, 1080, '#F8FAFC', [
      {id: 't1', kind: 'text', name: 'Header', x: 120, y: 90, width: 1200, height: 100, text: 'Temel Performans Göstergeleri', fontSize: 64, fontWeight: 'bold', color: '#0F172A'},
      {id: 's1', kind: 'shape', name: 'K1', shape: 'rect', x: 120, y: 280, width: 520, height: 560, fill: '#FFFFFF'},
      {id: 't2', kind: 'text', name: 'K1V', x: 160, y: 380, width: 440, height: 140, text: '%99.8', fontSize: 104, fontWeight: 'bold', color: '#2563EB'},
      {id: 's2', kind: 'shape', name: 'K2', shape: 'rect', x: 700, y: 280, width: 520, height: 560, fill: '#FFFFFF'},
      {id: 't3', kind: 'text', name: 'K2V', x: 740, y: 380, width: 440, height: 140, text: '0 ms', fontSize: 104, fontWeight: 'bold', color: '#059669'},
      {id: 's3', kind: 'shape', name: 'K3', shape: 'rect', x: 1280, y: 280, width: 520, height: 560, fill: '#FFFFFF'},
      {id: 't4', kind: 'text', name: 'K3V', x: 1320, y: 380, width: 440, height: 140, text: '100%', fontSize: 104, fontWeight: 'bold', color: '#7C3AED'},
    ]),
  },
  {
    id: 'tpl_slide_agenda',
    category: 'slide',
    nameTr: 'Gündem Slaytı',
    nameEn: 'Agenda Slide',
    doc: makeDoc('tpl_slide_agenda', 'Agenda Slide', 1920, 1080, '#FFFFFF', [
      {id: 's1', kind: 'shape', name: 'LeftBar', shape: 'rect', x: 0, y: 0, width: 640, height: 1080, fill: '#1E293B', brandRole: 'primary'},
      {id: 't1', kind: 'text', name: 'Title', x: 96, y: 420, width: 460, height: 180, text: 'GÜNDEM', fontSize: 92, fontWeight: 'bold', color: '#FFFFFF'},
      {id: 't2', kind: 'text', name: 'Items', x: 740, y: 240, width: 1060, height: 640, text: '01 · Mevcut Durum\n02 · Temel Özellikler\n03 · Güvenlik & Hız\n04 · Sonraki Adımlar', fontSize: 54, fontWeight: 'bold', color: '#0F172A'},
    ]),
  },
  {
    id: 'tpl_slide_closing',
    category: 'slide',
    nameTr: 'Teşekkürler Slaytı',
    nameEn: 'Thank You Slide',
    doc: makeDoc('tpl_slide_closing', 'Closing Slide', 1920, 1080, '#09090B', [
      {id: 't1', kind: 'text', name: 'Thanks', x: 200, y: 380, width: 1520, height: 180, text: 'Teşekkürler', fontSize: 124, fontWeight: 'bold', color: '#FFFFFF', textAlign: 'center'},
      {id: 't2', kind: 'text', name: 'Contact', x: 200, y: 600, width: 1520, height: 90, text: 'Sorularınız için iletişime geçebilirsiniz', fontSize: 42, color: '#A1A1AA', textAlign: 'center'},
    ]),
  },
  {
    id: 'tpl_print_poster',
    category: 'print',
    nameTr: 'A4 Etkinlik Afişi',
    nameEn: 'A4 Event Poster',
    doc: makeDoc('tpl_print_poster', 'A4 Poster', 1240, 1754, '#FEFCE8', [
      {id: 's1', kind: 'shape', name: 'Header', shape: 'rect', x: 0, y: 0, width: 1240, height: 420, fill: '#18181B', brandRole: 'primary'},
      {id: 't1', kind: 'text', name: 'Title', x: 96, y: 120, width: 1048, height: 220, text: 'TASARIM & TEKNOLOJİ GÜNLERİ', fontSize: 78, fontWeight: 'bold', color: '#FACC15'},
      {id: 't2', kind: 'text', name: 'Body', x: 96, y: 540, width: 1048, height: 320, text: 'Konuşmalar, canlı atölyeler ve topluluk buluşması.', fontSize: 52, color: '#27272A'},
      {id: 't3', kind: 'text', name: 'Footer', x: 96, y: 1520, width: 1048, height: 100, text: 'İSTANBUL · 15 MAYIS 2026', fontSize: 42, fontWeight: 'bold', color: '#18181B'},
    ]),
  },
  {
    id: 'tpl_print_bizcard',
    category: 'print',
    nameTr: 'Modern Kartvizit',
    nameEn: 'Modern Business Card',
    doc: makeDoc('tpl_print_bizcard', 'Business Card', 1050, 600, '#0F172A', [
      {id: 's1', kind: 'shape', name: 'Stripe', shape: 'rect', x: 0, y: 0, width: 28, height: 600, fill: '#3B82F6', brandRole: 'accent'},
      {id: 't1', kind: 'text', name: 'Name', x: 96, y: 150, width: 840, height: 96, text: 'AD SOYAD', fontSize: 64, fontWeight: 'bold', color: '#FFFFFF'},
      {id: 't2', kind: 'text', name: 'Role', x: 96, y: 256, width: 760, height: 60, text: 'Kıdemli Ürün Tasarımcısı', fontSize: 34, color: '#93C5FD'},
      {id: 't3', kind: 'text', name: 'Info', x: 96, y: 420, width: 840, height: 90, text: 'hello@example.com  ·  +90 555 000 00 00', fontSize: 28, color: '#CBD5E1'},
    ]),
  },
  {
    id: 'tpl_print_certificate',
    category: 'print',
    nameTr: 'Katılım Sertifikası',
    nameEn: 'Certificate of Achievement',
    doc: makeDoc('tpl_print_certificate', 'Certificate', 1754, 1240, '#FFFFFF', [
      {id: 's1', kind: 'shape', name: 'TopBand', shape: 'rect', x: 64, y: 64, width: 1626, height: 20, fill: '#1E3A8A', brandRole: 'primary'},
      {id: 't1', kind: 'text', name: 'Head', x: 140, y: 200, width: 1474, height: 110, text: 'BAŞARI SERTİFİKASI', fontSize: 82, fontWeight: 'bold', color: '#1E3A8A', textAlign: 'center'},
      {id: 't2', kind: 'text', name: 'Recipient', x: 140, y: 480, width: 1474, height: 140, text: 'Katılımcı Adı Soyadı', fontSize: 96, fontWeight: 'bold', color: '#0F172A', textAlign: 'center'},
      {id: 't3', kind: 'text', name: 'Note', x: 240, y: 680, width: 1274, height: 120, text: 'Programı başarıyla tamamladığı için bu belge verilmiştir.', fontSize: 40, color: '#475569', textAlign: 'center'},
      {id: 's2', kind: 'shape', name: 'BottomBand', shape: 'rect', x: 64, y: 1156, width: 1626, height: 20, fill: '#D97706', brandRole: 'accent'},
    ]),
  },
  {
    id: 'tpl_print_menu',
    category: 'print',
    nameTr: 'Fiyat Listesi / Menü',
    nameEn: 'Price List / Menu',
    doc: makeDoc('tpl_print_menu', 'Price List', 1240, 1754, '#1C1917', [
      {id: 't1', kind: 'text', name: 'Title', x: 100, y: 120, width: 1040, height: 120, text: 'MENÜ & FİYATLAR', fontSize: 78, fontWeight: 'bold', color: '#FDE68A', textAlign: 'center'},
      {id: 's1', kind: 'shape', name: 'Rule', shape: 'rect', x: 340, y: 260, width: 560, height: 6, fill: '#F59E0B', brandRole: 'accent'},
      {id: 't2', kind: 'text', name: 'List', x: 120, y: 360, width: 1000, height: 960, text: 'Espresso ................. 95 ₺\nFlat White .............. 135 ₺\nFiltre Kahve ............ 110 ₺\nMatcha Latte ............ 155 ₺', fontSize: 46, color: '#F5F5F4'},
    ]),
  },
];
