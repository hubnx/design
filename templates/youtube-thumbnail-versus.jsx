<Frame name="Versus" w={1280} h={720} flex="row" items="center" p={32} gap={24} bg="#101426">
  <Frame name="Film" w="fill" h="fill" flex="col" p={24} gap={18} rounded={24} bg="#FFC4AB">
    <Rectangle name="Film shot" w="fill" h="fill" rounded={12} fills={[linearGradient([['#FFAD82', 0], ['#E16E56', 0.6], ['#A9444A', 1]])]} />
    <Frame name="Film caption" w="fill" h="hug" flex="col" gap={4} items="center">
      <Text name="Format" textAlign="center" font="Bebas Neue" size={132} lineHeight="100%" color="#361A22">Film</Text>
      <Text name="Camera?" w="fill" textAlign="center" font="Titillium Web" size={34} weight={700} color="#672C2E">35 mm · $120</Text>
    </Frame>
  </Frame>
  <Text name="Versus" size={108} font="Bebas Neue" color="#FFFFFF">VS</Text>
  <Frame name="Digital" w="fill" h="fill" flex="col" p={24} gap={18} rounded={24} bg="#A8DDFF">
    <Rectangle name="Digital shot" w="fill" h="fill" rounded={12} fills={[linearGradient([['#3153A7', 0], ['#568DE6', 0.4], ['#90DAFD', 1]])]} />
    <Frame name="Digital caption" w="fill" h="hug" flex="col" gap={4} items="center">
      <Text name="Format" textAlign="center" font="Bebas Neue" size={132} lineHeight="100%" color="#101E48">Digital</Text>
      <Text name="Camera?" w="fill" textAlign="center" font="Titillium Web" size={34} weight={700} color="#19386A">24 MP · $850</Text>
    </Frame>
  </Frame>
</Frame>
