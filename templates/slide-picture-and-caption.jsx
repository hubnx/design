<Frame name="Picture and caption slide" w={1920} h={1080} flex="col" p={64} gap={32} bg="#181615">
  <Rectangle name="Feature photo?" w="fill" h="fill" rounded={24} fills={[linearGradient([['#F59E0B', 0], ['#C2410C', 0.5], ['#431407', 1]], { transform: [[0.85, 0.52, 0], [-0.52, 0.85, 0.25]] })]} />
  <Frame name="Caption bar ⇄" w="fill" h="hug" flex="row" p={44} gap={48} rounded={24} bg="#24201E" items="center">
    <Frame name="Title block" w="fill" h="hug" flex="col" gap={10}>
      <Text name="Location" w="fill" size={20} font="Poppins" weight={700} letterSpacing="10%" color="#F59E0B">KYOTO BOTANICAL GARDEN · OCT 2026</Text>
      <Text name="Headline" w="fill" size={52} font="Poppins" weight={700} lineHeight="106%" color="#FAF7F2">Timber Pavilion at Dawn</Text>
    </Frame>
    <Frame name="Caption block" w="fill" h="hug" flex="col" gap={12}>
      <Text name="Caption" w="fill" size={26} font="Lora" weight={400} lineHeight="148%" color="#FAF7F2">Cross-laminated cedar ribs filter morning light across the courtyard without a single steel column.</Text>
      <Text name="Photo credit?" w="fill" size={20} font="Poppins" weight={500} color="#D6CCC2">Photograph · Aoi Takahashi · Autumn Biennial Plate 08</Text>
    </Frame>
  </Frame>
</Frame>
