<Frame name="Photography logo" w={1000} h={1000} flex="col" p={64} gap={28} bg="#F2F0EC" items="center" justify="center">
  <Frame name="Camera lockup ⇄" w="fill" h="fill" flex="col" gap={36} items="center" justify="center">
    <Frame name="Aperture mark" w={224} h={224} flex="col" items="center" justify="center" p={20} rounded={999} bg="#141416">
      <Frame name="Lens ring" w="fill" h="fill" flex="col" items="center" justify="center" p={24} rounded={999} bg="#141416" stroke="#E09F5A" strokeWidth={4}>
        <Ellipse name="Lens glass" w="fill" h="fill" fills={[radialGradient([['#FDE68A', 0], ['#D97736', 0.52], ['#361F33', 1]])]} />
      </Frame>
    </Frame>
    <Frame name="Title stack" w="fill" h="hug" flex="col" gap={12} items="center" justify="center">
      <Text name="Studio name" w="fill" textAlign="center" size={68} font="Montserrat" weight={800} letterSpacing="12%" lineHeight="104%" color="#141416">KESTREL LIGHT</Text>
      <Text name="Specialty" w="fill" textAlign="center" size={24} font="Montserrat" weight={600} letterSpacing="26%" color="#47474F">PHOTOGRAPHY</Text>
      <Text name="Signature note?" w="fill" textAlign="center" size={40} font="Caveat" weight={700} color="#944110">portraits &amp; documentary</Text>
    </Frame>
  </Frame>
  <Frame name="Viewfinder footer?" w="fill" h="hug" flex="row" justify="between" items="center" px={16} pt={16}>
    <Text name="Format mark" size={18} font="Montserrat" weight={600} letterSpacing="16%" color="#47474F">35MM · DIGITAL</Text>
    <Text name="Location" size={18} font="Montserrat" weight={600} letterSpacing="16%" color="#47474F">PORTLAND, OR</Text>
  </Frame>
</Frame>
