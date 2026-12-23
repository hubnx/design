<Frame name="Webinar post" w={1080} h={1080} flex="col" p={80} gap={40} bg="#0F172A">
  <Frame name="Badge" w="hug" h="hug" px={24} py={12} rounded={999} bg="#38BDF8">
    <Text name="Badge text" size={28} font="Inter" weight={700} color="#0F172A">Free webinar</Text>
  </Frame>
  <Frame name="Body ⇄" w="fill" h="fill" flex="col" gap={48}>
    <Frame name="Words" w="fill" h="fill" flex="col" gap={24} justify="center">
      <Text name="Headline" w="fill" size={124} font="Inter" weight={800} lineHeight="100%" color="#F8FAFC">Price your first product</Text>
      <Text name="Subhead?" w="fill" size={34} font="Inter" weight={400} color="#CBD5E1">A live hour on finding the number people will pay</Text>
    </Frame>
    <Frame name="Speaker" w="fill" h="hug" flex="row" gap={24} items="center">
      <Ellipse name="Photo" w={180} h={180} fills={[linearGradient([['#BAE6FD', 0], ['#38BDF8', 0.55], ['#4F46E5', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
      <Frame name="Speaker words" w="fill" h="hug" flex="col" gap={6}>
        <Text name="Speaker name" w="fill" size={32} font="Inter" weight={700} color="#F8FAFC">Sam Rivera</Text>
        <Text name="Speaker role?" w="fill" size={24} font="Inter" weight={400} color="#94A3B8">Founder, two products sold</Text>
      </Frame>
    </Frame>
  </Frame>
  <Text name="When" w="fill" size={30} font="Inter" weight={600} color="#38BDF8">Thursday, 6 pm ET · link in bio</Text>
</Frame>
