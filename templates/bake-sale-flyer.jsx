<Frame name="Bake sale flyer" w={816} h={1056} flex="col" p={64} gap={32} bg="#FFF7EC">
  <Frame name="Top" w="fill" h="hug" flex="col" gap={16}>
    <Text name="Kicker?" w="fill" size={28} font="Caveat" weight={700} color="#C2410C">Everyone welcome</Text>
    <Text name="Headline" w="fill" size={104} font="Inter" weight={800} lineHeight="95%" color="#431407">Bake Sale</Text>
    <Text name="Subhead?" w="fill" size={32} font="Inter" weight={500} color="#7C2D12">Cookies, pies and bread, all made by our neighbors</Text>
  </Frame>
  <Frame name="Middle ⇄" w="fill" h="fill" flex="row" gap={32}>
    <Rectangle name="Picture?" w="fill" h="fill" rounded={24} bg="#FDBA74" />
    <Frame name="Details" w="fill" h="fill" flex="col" gap={20} justify="center">
      <Text name="Day" w="fill" size={44} font="Inter" weight={800} color="#431407">Saturday 10 am</Text>
      <Text name="Place" w="fill" size={28} font="Inter" weight={500} color="#7C2D12">Oak Street Community Hall</Text>
      <Text name="Note?" w="fill" size={22} font="Inter" weight={400} color="#9A3412">Every dollar goes to the school library</Text>
    </Frame>
  </Frame>
  <Frame name="Footer" w="fill" h="hug" flex="row" justify="between" items="center" py={20} px={28} rounded={20} bg="#C2410C">
    <Text name="Contact" size={22} font="Inter" weight={600} color="#FFF7EC">Text (503) 555-0142</Text>
    <Text name="Price" size={22} font="Inter" weight={600} color="#FFF7EC">Free entry</Text>
  </Frame>
</Frame>
