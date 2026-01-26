import { fetchApi } from '@libs/fetch';
import { Plugin } from '@typings/plugin';
import { load as parseHTML } from 'cheerio';

class Booktoki implements Plugin.PluginBase {
  id = 'booktoki.com';
  name = 'Booktoki';
  icon = 'src/kr/booktoki/icon.png'; // 아이콘 경로 확인 필요
  site = 'https://booktoki469.com'; // 도메인 변경 시 여기 수정
  version = '1.0.0';
  static url: string | undefined;

  async checkUrl() {
    if (!Booktoki.url) {
      // 리다이렉트 되는 주소를 찾기 위해 한번 호출
      const res = await fetchApi(this.site);
      if (!res.ok) Booktoki.url = this.site;
      else Booktoki.url = res.url.replace(/\/$/, '');
    }
  }

  // 1. 소설 목록 가져오기
  async popularNovels(
    pageNo: number,
    { showLatestNovels }: Plugin.PopularNovelsOptions,
  ): Promise<Plugin.NovelItem[]> {
    await this.checkUrl();
    
    // 정렬 방식이나 카테고리에 따라 URL 변경 가능 (기본: 완결소설)
    const url = `${Booktoki.url}/novel?book=완결소설&page=${pageNo}`;

    const res = await fetchApi(url);
    if (!res.ok) {
      throw new Error(`Failed to get popular novels: (${res.status}: ${res.statusText})`);
    }

    const body = await res.text();
    const $ = parseHTML(body);
    const novels: Plugin.NovelItem[] = [];

    // Booktoki 리스트 구조 (#webtoon-list-all > li) 파싱
    $('#webtoon-list-all > li').each((i, element) => {
      const $e = $(element);
      const title = $e.find('.title').text().trim();
      let link = $e.find('.in-lable a').attr('href');
      const cover = $e.find('.img-item img').attr('src');

      if (link && title) {
        // 링크에서 ID 추출 (예: /novel/12345 -> 12345)
        const id = link.split('/').pop()?.split('?')[0]; 
        
        if (id) {
            novels.push({
                name: title,
                cover: cover, // 이미지는 그대로 사용 (보통 절대경로거나 도메인 포함됨)
                path: id,     // 소설 ID만 저장
            });
        }
      }
    });

    return novels;
  }

  // 2. 소설 상세 정보 및 챕터 목록 가져오기
  async parseNovel(novelPath: string): Promise<Plugin.SourceNovel> {
    await this.checkUrl();
    // novelPath는 popularNovels에서 저장한 'id' (예: 11502769)
    const url = `${Booktoki.url}/novel/${novelPath}`;
    
    const res = await fetchApi(url);
    const body = await res.text();
    const $ = parseHTML(body);

    const novel: Plugin.SourceNovel = {
      path: novelPath,
      name: $('meta[name="subject"]').attr('content') || $('.toon-title').text().split('(')[0].trim(),
      cover: $('meta[property="og:image"]').attr('content') || '',
      summary: $('meta[name="description"]').attr('content') || '',
      author: 'Unknown', // 북토끼는 작가 표시가 명확하지 않은 경우가 많음
    };

    // 챕터 목록 파싱 (뷰어 페이지 내의 <select> 태그 분석)
    const chapters: Plugin.ChapterItem[] = [];
    
    $('select[name="wr_id"] option').each((i, element) => {
        const id = $(element).attr('value');
        const title = $(element).text().trim();

        if (id && title) {
            chapters.push({
                name: title,
                path: id, // 챕터 ID
                // releaseTime: null // 날짜 정보가 select 옵션에는 없음
            });
        }
    });

    // 보통 역순(최신화->1화)이므로 뒤집어줌
    novel.chapters = chapters.reverse();
    return novel;
  }

  // 3. 챕터 본문 가져오기
  async parseChapter(chapterPath: string): Promise<string> {
    await this.checkUrl();
    // chapterPath는 챕터 ID
    const url = `${Booktoki.url}/novel/${chapterPath}`;
    
    const res = await fetchApi(url);
    const body = await res.text();
    const $ = parseHTML(body);

    let content = '';
    const $container = $('#novel_content');

    // <p> 태그가 있는 경우
    if ($container.find('p').length > 0) {
        $container.find('p').each((i, el) => {
            content += $(el).text().trim() + '\n\n';
        });
    } else {
        // <p> 태그가 없는 경우 HTML 처리
        let rawHtml = $container.html();
        if (rawHtml) {
            content = rawHtml
                .replace(/<br\s*\/?>/gi, '\n')
                .replace(/<\/p>/gi, '\n\n')
                .replace(/<[^>]+>/g, ''); // 태그 제거
        }
    }

    // 불필요한 텍스트 제거
    content = content.replace(/&nbsp;/g, ' ').trim();

    return content;
  }

  // 4. 검색 기능
  async searchNovels(
    searchTerm: string,
    pageNo: number,
  ): Promise<Plugin.NovelItem[]> {
    await this.checkUrl();
    const url = `${Booktoki.url}/novel?stx=${encodeURIComponent(searchTerm)}&page=${pageNo}`;

    const res = await fetchApi(url);
    const body = await res.text();
    const $ = parseHTML(body);
    
    const novels: Plugin.NovelItem[] = [];

    // 리스트 파싱 로직 재사용
    $('#webtoon-list-all > li').each((i, element) => {
      const $e = $(element);
      const title = $e.find('.title').text().trim();
      let link = $e.find('.in-lable a').attr('href');
      const cover = $e.find('.img-item img').attr('src');

      if (link && title) {
        const id = link.split('/').pop()?.split('?')[0];
        if (id) {
            novels.push({
                name: title,
                cover: cover,
                path: id,
            });
        }
      }
    });

    return novels;
  }

  resolveUrl(path: string, isNovel?: boolean) {
      return (Booktoki.url ? Booktoki.url : this.site) + '/novel/' + path;
  }
}

export default new Booktoki();
