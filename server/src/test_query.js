import { prisma } from './lib/prisma.js';

async function main() {
  const courseId = "cmqqoc90900002tvqs3q2ks0l";
  const materials = await prisma.examMaterial.findMany({
    where: {
      OR: [
        { exam: { courseId } },
        { cbtExam: { courseId } }
      ]
    },
    include: {
      exam: { select: { title: true, courseId: true } },
      cbtExam: { select: { title: true, courseId: true } }
    }
  });
  console.log('Query result for courseId cmqqoc90900002tvqs3q2ks0l:', JSON.stringify(materials, null, 2));
}

main()
  .catch(e => console.error(e))
  .finally(async () => {
    await prisma.$disconnect();
  });
