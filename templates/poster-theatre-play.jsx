<Frame name="Theatre play poster" w={1056} h={1632} flex="col" bg="#390D20">
  <Frame name="Playbill ⇄" w="fill" h="fill" flex="col">
    <Frame name="Stage?" w="fill" h="fill" flex="row" gap={18} px={48} bg="#390D20">
      <Rectangle name="Left wing?" w={32} h="fill" bg="#A22339" />
      <Rectangle name="Cast photo" w="fill" h="fill" rounded={999} bg={radialGradient([['#FFE6AB', 0], ['#FF7854', 0.5], ['#BC2039', 1]])} />
      <Rectangle name="Right wing?" w={32} h="fill" bg="#A22339" />
    </Frame>
    <Frame name="Billing" w="fill" h="hug" flex="col" justify="center" px={44} py={48} gap={24}>
      <Text name="Tagline?" w="fill" textAlign="center" size={32} font="Playfair Display" italic color="#FFB69B">Two sisters. One key. An empty hotel.</Text>
      <Text name="Play" w="fill" textAlign="center" size={136} font="Playfair Display" weight={700} lineHeight="112%" color="#FFF0CF">The Last Bell</Text>
      <Text name="Playwright" w="fill" textAlign="center" size={26} font="Montserrat" weight={600} letterSpacing={4} color="#FFB69B">A PLAY BY NORA VALE</Text>
    </Frame>
    <Frame name="Box office" w="fill" h="hug" flex="col" justify="center" px={44} py={42} gap={12} bg="#FFE9C2">
      <Text name="Performance" w="fill" textAlign="center" size={42} font="Playfair Display" weight={700} color="#390D20">Friday, March 12, 2027 · 7:30 pm</Text>
      <Text name="Theatre" w="fill" textAlign="center" size={28} font="Montserrat" weight={500} color="#390D20">Lyric Theatre · 16 Tansy Street, Bristol</Text>
      <Text name="Tickets" w="fill" textAlign="center" size={30} font="Montserrat" weight={700} color="#8F1D37">£18 at the door</Text>
    </Frame>
  </Frame>
</Frame>
