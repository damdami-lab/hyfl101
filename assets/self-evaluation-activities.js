const classroomActivity = '학급 자율활동';

const evaluationActivities = {
  autonomy: [
    classroomActivity,
    '고전 깊이 읽기',
    '교내 도서관 과거제',
    '문화제',
    '교내 모의유엔',
    '소규모 테마형 교육여행',
    '수련활동',
    '강동교육벨트 학교연합 교육과정',
    '전공어탐색 프로그램',
    '홍보대사단(HY4U)',
    '문학 답사',
    '매쓰커넥트',
    '법원에 가다',
    '역사네컷',
    '지리인사이트',
    '과학적 문제해결 서바이벌',
    '전공 문화 학술제',
  ],
  career: [
    '영문학 세미나',
    '교내 경영자 과정',
    '고전기반 현대사회 연구',
    '진로심화스터디',
    '진로탐색특강',
    '사이언스360',
  ],
  isContentOptional(kind, activity) {
    return kind === 'autonomy' && activity === classroomActivity;
  },
};

if (typeof module !== 'undefined' && module.exports) module.exports = evaluationActivities;
else window.evaluationActivities = evaluationActivities;
